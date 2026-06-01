// SEO runner (RUNNER-seo-runner — phase-5).
//
// Dispatches 9 pure-JS SEO tools that work without network access.
// Server-dependent tools (website_analyzer, redirect_checker,
// jsonld_validator that needs Google's API) stay todo.
//
// Tools shipped:
//   1. seo.meta_tag_generator
//   2. seo.h1_tag_checker
//   3. seo.keyword_density
//   4. seo.robots_txt_generator
//   5. seo.sitemap_generator
//   6. seo.schema_markup_generator
//   7. seo.og_tag_previewer
//   8. seo.canonical_url_generator
//   9. seo.serp_previewer

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}
function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string') throw new ValidationError(`Input '${key}' must be a string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}
function asBool(v: unknown, dflt: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'string') return v === 'true' || v === '1';
  return dflt;
}
function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ──────────────────────────────────────────────────────────────────────
// 1. meta_tag_generator — full <head> meta tag bundle.
// ──────────────────────────────────────────────────────────────────────
function metaTagGenerator(inputs: RunInputs): RunOutputs {
  const title = asString(inputs.title, '').trim();
  const description = asString(inputs.description, '').trim();
  const url = asString(inputs.url, '').trim();
  const image = asString(inputs.image, '').trim();
  const twitterHandle = asString(inputs.twitter_handle, '').trim();
  const keywords = asString(inputs.keywords, '').trim();
  const author = asString(inputs.author, '').trim();
  const lines: string[] = [];
  if (title) lines.push(`<title>${escapeXml(title)}</title>`);
  if (description) lines.push(`<meta name="description" content="${escapeXml(description)}">`);
  if (keywords) lines.push(`<meta name="keywords" content="${escapeXml(keywords)}">`);
  if (author) lines.push(`<meta name="author" content="${escapeXml(author)}">`);
  lines.push(`<meta name="viewport" content="width=device-width, initial-scale=1">`);
  if (url) lines.push(`<link rel="canonical" href="${escapeXml(url)}">`);
  // Open Graph
  if (title) lines.push(`<meta property="og:title" content="${escapeXml(title)}">`);
  if (description) lines.push(`<meta property="og:description" content="${escapeXml(description)}">`);
  if (url) lines.push(`<meta property="og:url" content="${escapeXml(url)}">`);
  if (image) lines.push(`<meta property="og:image" content="${escapeXml(image)}">`);
  lines.push(`<meta property="og:type" content="website">`);
  // Twitter
  lines.push(`<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`);
  if (title) lines.push(`<meta name="twitter:title" content="${escapeXml(title)}">`);
  if (description) lines.push(`<meta name="twitter:description" content="${escapeXml(description)}">`);
  if (image) lines.push(`<meta name="twitter:image" content="${escapeXml(image)}">`);
  if (twitterHandle) {
    const h = twitterHandle.replace(/^@?/, '@');
    lines.push(`<meta name="twitter:site" content="${escapeXml(h)}">`);
  }
  return { html: lines.join('\n'), line_count: lines.length };
}

// ──────────────────────────────────────────────────────────────────────
// 2. h1_tag_checker — count H1s, find missing/multiple, report.
// ──────────────────────────────────────────────────────────────────────
const H1_REGEX = /<h1\b[^>]*>([\s\S]*?)<\/h1>/gi;
function h1TagChecker(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  const matches = [...html.matchAll(H1_REGEX)];
  const contents = matches.map((m) => m[1]!.replace(/<[^>]+>/g, '').trim());
  const status =
    matches.length === 0 ? 'missing' :
    matches.length === 1 ? 'ok' : 'multiple';
  let recommendation: string;
  if (status === 'missing') recommendation = 'No H1 found. Every indexable page needs exactly one H1 — Google uses it as a strong topic signal.';
  else if (status === 'multiple') recommendation = 'Multiple H1s found. Use one H1 per page; convert the others to H2.';
  else recommendation = 'Exactly one H1 — perfect.';
  return {
    count: matches.length,
    contents,
    status,
    recommendation,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. keyword_density — word frequency + density % over plain text.
// ──────────────────────────────────────────────────────────────────────
const STOP_WORDS = new Set([
  'a','an','the','and','or','but','if','in','on','at','to','for','of','with','by','from','as','is','are','was','were','be','been','being','have','has','had','do','does','did','will','would','could','should','may','might','must','can','that','this','these','those','i','you','he','she','it','we','they','my','your','his','her','its','our','their','me','him','us','them','what','which','who','whom','whose','where','when','why','how','all','any','both','each','few','more','most','other','some','such','no','nor','not','only','own','same','so','than','too','very','just','also',
]);
function keywordDensity(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const removeStopWords = asBool(inputs.remove_stop_words, true);
  const top = Math.max(1, Math.min(50, Math.floor(asNumber(inputs.top, 20))));
  const clean = text.toLowerCase().replace(/<[^>]+>/g, ' ').replace(/[^\p{L}\p{N}\s'-]/gu, ' ');
  const words = clean.split(/\s+/).filter((w) => w.length > 0);
  const total = words.length;
  const filtered = removeStopWords ? words.filter((w) => !STOP_WORDS.has(w)) : words;
  const counts = new Map<string, number>();
  for (const w of filtered) counts.set(w, (counts.get(w) ?? 0) + 1);
  const denom = filtered.length || 1;
  const ranked = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, top)
    .map(([word, count]) => ({ word, count, density: Math.round((count / denom) * 10000) / 100 }));
  return {
    keywords: ranked,
    total_words: total,
    filtered_words: filtered.length,
    unique_words: counts.size,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. robots_txt_generator
// ──────────────────────────────────────────────────────────────────────
interface RobotsRule { user_agent: string; allow?: string[]; disallow?: string[]; crawl_delay?: number; }
function robotsTxtGenerator(inputs: RunInputs): RunOutputs {
  const rulesRaw = inputs.rules;
  let rules: RobotsRule[] = [];
  if (Array.isArray(rulesRaw)) {
    rules = rulesRaw.filter((r): r is RobotsRule => !!r && typeof r === 'object').map((r) => r as RobotsRule);
  }
  if (rules.length === 0) {
    rules = [{ user_agent: '*', disallow: [], allow: [] }];
  }
  const sitemap = asString(inputs.sitemap, '').trim();
  const lines: string[] = [];
  for (let i = 0; i < rules.length; i++) {
    if (i > 0) lines.push('');
    const r = rules[i]!;
    lines.push(`User-agent: ${r.user_agent || '*'}`);
    for (const path of r.disallow ?? []) lines.push(`Disallow: ${path}`);
    for (const path of r.allow ?? []) lines.push(`Allow: ${path}`);
    if (typeof r.crawl_delay === 'number') lines.push(`Crawl-delay: ${r.crawl_delay}`);
  }
  if (sitemap) { lines.push(''); lines.push(`Sitemap: ${sitemap}`); }
  return { robots_txt: lines.join('\n'), rule_count: rules.length };
}

// ──────────────────────────────────────────────────────────────────────
// 5. sitemap_generator — XML sitemap.
// ──────────────────────────────────────────────────────────────────────
interface SitemapUrl { url: string; last_mod?: string; change_freq?: string; priority?: number; }
function sitemapGenerator(inputs: RunInputs): RunOutputs {
  const urlsRaw = inputs.urls;
  let urls: SitemapUrl[] = [];
  if (Array.isArray(urlsRaw)) {
    urls = urlsRaw.filter((u): u is SitemapUrl => !!u && typeof u === 'object' && typeof (u as SitemapUrl).url === 'string').map((u) => u as SitemapUrl);
  }
  if (urls.length === 0) throw new ValidationError(`Input 'urls' must be a non-empty array of { url, last_mod?, change_freq?, priority? }`);
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  for (const entry of urls) {
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(entry.url)}</loc>`);
    if (entry.last_mod) lines.push(`    <lastmod>${escapeXml(entry.last_mod)}</lastmod>`);
    if (entry.change_freq) lines.push(`    <changefreq>${escapeXml(entry.change_freq)}</changefreq>`);
    if (typeof entry.priority === 'number') lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
    lines.push('  </url>');
  }
  lines.push('</urlset>');
  return { sitemap_xml: lines.join('\n'), url_count: urls.length };
}

// ──────────────────────────────────────────────────────────────────────
// 6. schema_markup_generator — JSON-LD scaffolding for common types.
// ──────────────────────────────────────────────────────────────────────
function schemaMarkupGenerator(inputs: RunInputs): RunOutputs {
  const type = asString(inputs.type, 'WebSite');
  const baseFields: Record<string, unknown> = { '@context': 'https://schema.org', '@type': type };
  // Merge passed-in fields verbatim (typed loosely).
  const fields = inputs.fields;
  if (fields && typeof fields === 'object' && !Array.isArray(fields)) {
    Object.assign(baseFields, fields as Record<string, unknown>);
  }
  const json = JSON.stringify(baseFields, null, 2);
  const html = `<script type="application/ld+json">\n${json}\n</script>`;
  return { json_ld: json, html, type };
}

// ──────────────────────────────────────────────────────────────────────
// 7. og_tag_previewer — generate Open Graph + Twitter Card preview tags.
//    Echo input + provide computed snippets.
// ──────────────────────────────────────────────────────────────────────
function ogTagPreviewer(inputs: RunInputs): RunOutputs {
  const title = asString(inputs.title, '').trim();
  const description = asString(inputs.description, '').trim();
  const url = asString(inputs.url, '').trim();
  const image = asString(inputs.image, '').trim();
  const siteName = asString(inputs.site_name, '').trim();
  const lines: string[] = [];
  if (title) lines.push(`<meta property="og:title" content="${escapeXml(title)}">`);
  if (description) lines.push(`<meta property="og:description" content="${escapeXml(description)}">`);
  if (url) lines.push(`<meta property="og:url" content="${escapeXml(url)}">`);
  if (image) lines.push(`<meta property="og:image" content="${escapeXml(image)}">`);
  if (siteName) lines.push(`<meta property="og:site_name" content="${escapeXml(siteName)}">`);
  lines.push(`<meta property="og:type" content="website">`);
  return {
    og_tags: lines.join('\n'),
    title, description, url, image, site_name: siteName,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. canonical_url_generator — normalize a URL into canonical form.
// ──────────────────────────────────────────────────────────────────────
function canonicalUrlGenerator(inputs: RunInputs): RunOutputs {
  const raw = requireString(inputs, 'url');
  const stripTrailingSlash = asBool(inputs.strip_trailing_slash, true);
  const stripWww = asBool(inputs.strip_www, false);
  const forceHttps = asBool(inputs.force_https, true);
  const lowercaseHost = asBool(inputs.lowercase_host, true);
  let u: URL;
  try { u = new URL(raw); } catch { throw new ValidationError(`'${raw}' is not a valid URL`); }
  if (forceHttps) u.protocol = 'https:';
  if (lowercaseHost) u.hostname = u.hostname.toLowerCase();
  if (stripWww && u.hostname.startsWith('www.')) u.hostname = u.hostname.slice(4);
  // Sort query params for deterministic ordering.
  const params = [...u.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b));
  u.search = '';
  for (const [k, v] of params) u.searchParams.append(k, v);
  // Strip fragment.
  u.hash = '';
  let out = u.toString();
  if (stripTrailingSlash && out.endsWith('/') && u.pathname !== '/') out = out.slice(0, -1);
  return {
    canonical: out,
    link_tag: `<link rel="canonical" href="${escapeXml(out)}">`,
    input: raw,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 9. serp_previewer — render a Google-style SERP entry preview.
// ──────────────────────────────────────────────────────────────────────
function serpPreviewer(inputs: RunInputs): RunOutputs {
  const title = asString(inputs.title, '').trim();
  const url = asString(inputs.url, '').trim();
  const description = asString(inputs.description, '').trim();
  const titleLen = title.length;
  const descLen = description.length;
  // Pixel approximations (Google truncates ~580 px for title, ~990 px for desc).
  const titleTruncated = titleLen > 60;
  const descTruncated = descLen > 160;
  return {
    title,
    url,
    description,
    title_length: titleLen,
    description_length: descLen,
    title_truncated: titleTruncated,
    description_truncated: descTruncated,
    title_warning: titleTruncated ? `Title is ${titleLen} chars — Google truncates around 60.` : null,
    description_warning: descTruncated ? `Description is ${descLen} chars — Google truncates around 160.` : null,
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'seo.meta_tag_generator': metaTagGenerator,
  'seo.h1_tag_checker': h1TagChecker,
  'seo.keyword_density': keywordDensity,
  'seo.robots_txt_generator': robotsTxtGenerator,
  'seo.sitemap_generator': sitemapGenerator,
  'seo.schema_markup_generator': schemaMarkupGenerator,
  'seo.og_tag_previewer': ogTagPreviewer,
  'seo.canonical_url_generator': canonicalUrlGenerator,
  'seo.serp_previewer': serpPreviewer,
};

export const SEO_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'seo-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);

  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  const handler = HANDLERS[toolId];
  if (!handler) {
    const result: RunFailure = {
      ok: false, errorCode: 'UNKNOWN_TOOL',
      errorMessage: `seo-runner does not handle tool '${toolId}'`,
      durationMs: performance.now() - start,
    };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
    return result;
  }
  try {
    const outputs = handler(opts.inputs);
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const seoRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['seo']),
  run,
};

export default seoRunner;
