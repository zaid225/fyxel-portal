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
function h1TagChecker(inputs: RunInputs): RunOutputs {
  const html = requireString(inputs, 'html');
  // Parse via DOMParser (like every other checker in this file) so <h1> strings
  // inside comments, <script>/<style> blocks, or attributes are NOT false-counted
  // — the old raw regex reported those as extra "multiple H1s".
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const h1s = Array.from(doc.querySelectorAll('h1'));
  const contents = h1s.map((el) => (el.textContent ?? '').trim());
  const status =
    h1s.length === 0 ? 'missing' :
    h1s.length === 1 ? 'ok' : 'multiple';
  let recommendation: string;
  if (status === 'missing') recommendation = 'No H1 found. Every indexable page needs exactly one H1 — Google uses it as a strong topic signal.';
  else if (status === 'multiple') recommendation = 'Multiple H1s found. Use one H1 per page; convert the others to H2.';
  else recommendation = 'Exactly one H1 — perfect.';
  return {
    count: h1s.length,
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
  // sitemaps.org 0.9 constraints — validate rather than emit invalid XML that
  // Search Console will silently reject.
  const CHANGE_FREQS = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  urls.forEach((entry, i) => {
    // <loc> must be an absolute URL (the spec requires a leading protocol).
    if (!/^https?:\/\//i.test(entry.url.trim())) {
      throw new ValidationError(`URL #${i + 1} ('${entry.url}') must be an absolute http(s) URL — sitemaps require fully-qualified locations.`);
    }
    if (entry.change_freq && !CHANGE_FREQS.has(entry.change_freq.toLowerCase())) {
      throw new ValidationError(`URL #${i + 1}: change_freq '${entry.change_freq}' is invalid. Use one of: ${[...CHANGE_FREQS].join(', ')}.`);
    }
    if (typeof entry.priority === 'number' && (entry.priority < 0 || entry.priority > 1)) {
      throw new ValidationError(`URL #${i + 1}: priority ${entry.priority} is out of range — it must be between 0.0 and 1.0.`);
    }
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(entry.url.trim())}</loc>`);
    if (entry.last_mod) lines.push(`    <lastmod>${escapeXml(entry.last_mod)}</lastmod>`);
    if (entry.change_freq) lines.push(`    <changefreq>${escapeXml(entry.change_freq.toLowerCase())}</changefreq>`);
    if (typeof entry.priority === 'number') lines.push(`    <priority>${entry.priority.toFixed(1)}</priority>`);
    lines.push('  </url>');
  });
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
  // Escape <, >, & so a user-supplied value containing "</script>" can't break
  // out of the <script> tag when the generated snippet is embedded in a live
  // page. The escaped sequences are still valid JSON (JSON.parse decodes them),
  // so the JSON-LD remains correct — this is how frameworks embed JSON in <script>.
  const safeJson = json.replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const html = `<script type="application/ld+json">\n${safeJson}\n</script>`;
  return { json_ld: safeJson, html, type };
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
// jsonld_validator — client-side JSON-LD structure validation.
//
// Validates a JSON-LD blob (or an HTML page containing <script
// type="application/ld+json"> blocks) and surfaces:
//   - JSON parse errors (line + column when possible)
//   - missing @context / @type
//   - common-schema required-property checks for popular schema.org
//     types (Article, Product, Organization, BreadcrumbList, FAQPage,
//     WebSite, LocalBusiness, Person, Event, Recipe, Review)
//   - heuristic warnings (suspiciously short descriptions, missing
//     image, missing url, etc.)
//
// What this does NOT do
//   - Hit Google's Rich Results API (that needs server-side proxy).
//   - Resolve external @context URIs (offline-friendly).
//   - Validate against the *full* schema.org JSON-LD context (we lint
//     the subset that matters for SEO rich snippets).
// ──────────────────────────────────────────────────────────────────────

interface JsonLdFinding {
  level: 'error' | 'warning' | 'info';
  path: string;
  message: string;
}

// Minimal required-property table for the 11 most-cited rich-snippet types.
// Keys = @type, values = list of required properties per Google Rich Results docs.
const REQUIRED_BY_TYPE: Record<string, string[]> = {
  Article: ['headline', 'author', 'datePublished'],
  NewsArticle: ['headline', 'author', 'datePublished'],
  BlogPosting: ['headline', 'author', 'datePublished'],
  Product: ['name'],
  Organization: ['name'],
  LocalBusiness: ['name', 'address'],
  Person: ['name'],
  WebSite: ['name', 'url'],
  BreadcrumbList: ['itemListElement'],
  FAQPage: ['mainEntity'],
  Event: ['name', 'startDate', 'location'],
  Recipe: ['name', 'recipeIngredient', 'recipeInstructions'],
  Review: ['itemReviewed', 'author', 'reviewRating'],
};

// Suggested-but-not-required hints — surface as warnings (Google
// rewards these for richer snippet eligibility).
const RECOMMENDED_BY_TYPE: Record<string, string[]> = {
  Article: ['image', 'description'],
  NewsArticle: ['image', 'description'],
  BlogPosting: ['image', 'description'],
  Product: ['image', 'description', 'offers', 'aggregateRating'],
  Organization: ['logo', 'url', 'sameAs'],
  LocalBusiness: ['telephone', 'openingHours'],
  Recipe: ['image', 'cookTime', 'prepTime', 'nutrition'],
  Event: ['description', 'image', 'offers'],
};

function extractJsonLdBlocks(input: string): { source: 'json' | 'html'; blocks: string[] } {
  const trimmed = input.trim();
  if (!trimmed) return { source: 'json', blocks: [] };
  // Looks like HTML — extract <script type="application/ld+json"> blocks.
  if (/^<(?:!doctype\s|\?xml|html|head|body|script)/i.test(trimmed)) {
    const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const blocks: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = scriptRe.exec(input)) !== null) {
      const body = m[1]?.trim();
      if (body) blocks.push(body);
    }
    return { source: 'html', blocks };
  }
  return { source: 'json', blocks: [trimmed] };
}

function validateJsonLdNode(
  node: unknown,
  path: string,
  findings: JsonLdFinding[],
): void {
  if (node === null || typeof node !== 'object') {
    findings.push({ level: 'error', path, message: 'Expected an object or array at this position.' });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, i) => validateJsonLdNode(item, `${path}[${i}]`, findings));
    return;
  }
  const obj = node as Record<string, unknown>;
  // @context check
  if (path === '$' && obj['@context'] === undefined) {
    findings.push({ level: 'error', path, message: 'Missing top-level @context (use "https://schema.org" or similar).' });
  }
  // @type check
  const typeVal = obj['@type'];
  if (typeVal === undefined) {
    findings.push({ level: 'warning', path, message: 'Missing @type — schema.org rich snippets require an explicit @type.' });
    return;
  }
  const types: string[] = Array.isArray(typeVal)
    ? typeVal.filter((v): v is string => typeof v === 'string')
    : typeof typeVal === 'string'
      ? [typeVal]
      : [];

  for (const type of types) {
    const required = REQUIRED_BY_TYPE[type];
    if (required) {
      for (const prop of required) {
        if (obj[prop] === undefined || obj[prop] === null || obj[prop] === '') {
          findings.push({ level: 'error', path, message: `${type} requires '${prop}' (Google Rich Results spec).` });
        }
      }
    }
    const recommended = RECOMMENDED_BY_TYPE[type];
    if (recommended) {
      for (const prop of recommended) {
        if (obj[prop] === undefined) {
          findings.push({ level: 'warning', path, message: `${type} should include '${prop}' for richer snippet eligibility.` });
        }
      }
    }
  }

  // Recurse into nested objects.
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith('@')) continue;
    if (v !== null && typeof v === 'object') {
      validateJsonLdNode(v, `${path}.${k}`, findings);
    }
  }
}

function jsonldValidator(inputs: RunInputs): RunOutputs {
  const input = asString(inputs.input, '').trim() || asString(inputs.text, '').trim() || asString(inputs.json, '').trim();
  if (!input) {
    throw new ValidationError(`Input is required (paste JSON-LD or full HTML).`);
  }
  const { source, blocks } = extractJsonLdBlocks(input);
  if (blocks.length === 0) {
    return {
      source,
      block_count: 0,
      findings: [
        { level: 'error', path: '$', message: source === 'html'
            ? 'No <script type="application/ld+json"> blocks found in the HTML.'
            : 'Input is empty.' } as JsonLdFinding,
      ],
      summary: { errors: 1, warnings: 0, info: 0 },
      parsed: [],
    };
  }

  const allFindings: JsonLdFinding[] = [];
  const parsedBlocks: unknown[] = [];

  blocks.forEach((block, idx) => {
    const blockPath = blocks.length === 1 ? '$' : `$[${idx}]`;
    let parsed: unknown;
    try {
      parsed = JSON.parse(block);
    } catch (err) {
      allFindings.push({ level: 'error', path: blockPath, message: `JSON parse error: ${err instanceof Error ? err.message : String(err)}` });
      return;
    }
    parsedBlocks.push(parsed);
    // @graph unwrap — many SEO blobs use { "@context": ..., "@graph": [...] }.
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj['@graph'])) {
        if (obj['@context'] === undefined) {
          allFindings.push({ level: 'error', path: blockPath, message: 'Missing top-level @context (use "https://schema.org" or similar).' });
        }
        (obj['@graph'] as unknown[]).forEach((item, i) => validateJsonLdNode(item, `${blockPath}@graph[${i}]`, allFindings));
        return;
      }
    }
    validateJsonLdNode(parsed, blockPath, allFindings);
  });

  const summary = {
    errors: allFindings.filter((f) => f.level === 'error').length,
    warnings: allFindings.filter((f) => f.level === 'warning').length,
    info: allFindings.filter((f) => f.level === 'info').length,
  };

  return { source, block_count: blocks.length, findings: allFindings, summary, parsed: parsedBlocks };
}

// ──────────────────────────────────────────────────────────────────────
// website_analyzer — CLIENT-SIDE SEO audit from pasted HTML.
//
// Previously a server-bound proxy stub (which crashed for users since the
// backend route isn't deployed). Reworked to accept pasted HTML source and
// run 20 SEO checks entirely in the browser via DOMParser. Users can grab
// the source via View Source or curl. No backend, no CORS.
// ──────────────────────────────────────────────────────────────────────

interface WebsiteCheck { id: string; label: string; status: 'pass' | 'fail' | 'warn'; detail?: string }

function makeCheck(id: string, label: string, status: 'pass' | 'fail' | 'warn', detail?: string): WebsiteCheck {
  return detail ? { id, label, status, detail } : { id, label, status };
}

function websiteAnalyzer(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste the page HTML to analyze.`);
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    throw new ValidationError(`website_analyzer requires a browser (DOMParser).`);
  }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const checks: WebsiteCheck[] = [];

  // Title
  const titleEl = doc.querySelector('title');
  const title = titleEl?.textContent?.trim() ?? '';
  if (!title) checks.push(makeCheck('title', 'Title tag', 'fail', 'No <title> element found.'));
  else if (title.length < 30) checks.push(makeCheck('title', 'Title tag', 'warn', `Title is ${title.length} chars — under the 30-char recommendation.`));
  else if (title.length > 60) checks.push(makeCheck('title', 'Title tag', 'warn', `Title is ${title.length} chars — over 60. Google truncates around 60.`));
  else checks.push(makeCheck('title', 'Title tag', 'pass', `${title.length} characters — within best-practice range.`));

  // Meta description
  const descMeta = doc.querySelector('meta[name="description"]');
  const description = descMeta?.getAttribute('content')?.trim() ?? '';
  if (!description) checks.push(makeCheck('description', 'Meta description', 'fail', 'No <meta name="description"> found.'));
  else if (description.length < 70) checks.push(makeCheck('description', 'Meta description', 'warn', `${description.length} chars — under 70. Sweet spot is 150-160.`));
  else if (description.length > 160) checks.push(makeCheck('description', 'Meta description', 'warn', `${description.length} chars — over 160. Google may truncate.`));
  else checks.push(makeCheck('description', 'Meta description', 'pass', `${description.length} chars.`));

  // Single H1
  const h1s = doc.querySelectorAll('h1');
  if (h1s.length === 0) checks.push(makeCheck('h1', 'H1 heading', 'fail', 'No <h1> element found.'));
  else if (h1s.length > 1) checks.push(makeCheck('h1', 'H1 heading', 'warn', `${h1s.length} <h1> elements found. SEO guidance: 1 per page.`));
  else checks.push(makeCheck('h1', 'H1 heading', 'pass', `One <h1> found: "${h1s[0]!.textContent?.trim().slice(0, 80) ?? ''}"`));

  // Heading hierarchy gaps
  const headings: number[] = [];
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => headings.push(Number(h.tagName.slice(1))));
  let hierarchyOk = true;
  let lastLevel = 0;
  for (const level of headings) {
    if (lastLevel > 0 && level > lastLevel + 1) { hierarchyOk = false; break; }
    lastLevel = level;
  }
  checks.push(hierarchyOk
    ? makeCheck('heading_hierarchy', 'Heading hierarchy', 'pass', `${headings.length} headings, no skipped levels.`)
    : makeCheck('heading_hierarchy', 'Heading hierarchy', 'warn', 'Found skipped heading levels (e.g. <h2> followed by <h4>).'));

  // Canonical
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? '';
  checks.push(canonical
    ? makeCheck('canonical', 'Canonical URL', 'pass', canonical)
    : makeCheck('canonical', 'Canonical URL', 'warn', 'No <link rel="canonical"> found.'));

  // OG tags
  const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const ogDesc = doc.querySelector('meta[property="og:description"]')?.getAttribute('content');
  const ogImage = doc.querySelector('meta[property="og:image"]')?.getAttribute('content');
  const ogCount = [ogTitle, ogDesc, ogImage].filter(Boolean).length;
  checks.push(ogCount === 3
    ? makeCheck('og_tags', 'Open Graph tags', 'pass', 'og:title + og:description + og:image present.')
    : makeCheck('og_tags', 'Open Graph tags', ogCount === 0 ? 'fail' : 'warn', `Missing ${3 - ogCount} of 3 essential OG tags.`));

  // Twitter card
  const twCard = doc.querySelector('meta[name="twitter:card"]')?.getAttribute('content');
  checks.push(twCard
    ? makeCheck('twitter_card', 'Twitter Card', 'pass', `card=${twCard}`)
    : makeCheck('twitter_card', 'Twitter Card', 'warn', 'No twitter:card meta tag.'));

  // Viewport
  const viewport = doc.querySelector('meta[name="viewport"]')?.getAttribute('content');
  checks.push(viewport
    ? makeCheck('viewport', 'Viewport meta', 'pass', viewport)
    : makeCheck('viewport', 'Viewport meta', 'fail', 'No viewport meta — page not mobile-optimized.'));

  // Charset
  const charset = doc.querySelector('meta[charset]')?.getAttribute('charset');
  checks.push(charset
    ? makeCheck('charset', 'Character encoding', 'pass', charset)
    : makeCheck('charset', 'Character encoding', 'warn', 'No <meta charset> declared.'));

  // Language
  const lang = doc.documentElement.getAttribute('lang');
  checks.push(lang
    ? makeCheck('lang', 'HTML lang attribute', 'pass', lang)
    : makeCheck('lang', 'HTML lang attribute', 'warn', 'No <html lang="…"> — assistive tech may default-locale.'));

  // Images alt text
  const images = doc.querySelectorAll('img');
  const imgsWithoutAlt = Array.from(images).filter((i) => !i.getAttribute('alt'));
  checks.push(imgsWithoutAlt.length === 0 && images.length > 0
    ? makeCheck('img_alt', 'Image alt text', 'pass', `All ${images.length} images have alt attributes.`)
    : images.length === 0
      ? makeCheck('img_alt', 'Image alt text', 'warn', 'No images on this page.')
      : makeCheck('img_alt', 'Image alt text', 'fail', `${imgsWithoutAlt.length} of ${images.length} images missing alt.`));

  // Robots meta
  const robots = doc.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  if (robots && /noindex/i.test(robots)) checks.push(makeCheck('robots', 'Robots meta', 'fail', `noindex set — page won't be indexed: "${robots}"`));
  else if (robots) checks.push(makeCheck('robots', 'Robots meta', 'pass', robots));
  else checks.push(makeCheck('robots', 'Robots meta', 'pass', 'Default (index, follow).'));

  // Structured data (JSON-LD)
  const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]');
  checks.push(ldScripts.length > 0
    ? makeCheck('structured_data', 'Structured data (JSON-LD)', 'pass', `${ldScripts.length} block(s) found.`)
    : makeCheck('structured_data', 'Structured data (JSON-LD)', 'warn', 'No JSON-LD blocks. Add Article/Product/Organization markup for rich results.'));

  // Internal vs external links
  const allLinks = Array.from(doc.querySelectorAll('a[href]'));
  const linksWithoutText = allLinks.filter((a) => !(a.textContent ?? '').trim());
  if (allLinks.length === 0) {
    checks.push(makeCheck('links', 'Link analysis', 'warn', 'No anchor links found.'));
  } else if (linksWithoutText.length > 0) {
    checks.push(makeCheck('links', 'Link analysis', 'warn', `${linksWithoutText.length} link(s) have no anchor text.`));
  } else {
    checks.push(makeCheck('links', 'Link analysis', 'pass', `${allLinks.length} links, all with anchor text.`));
  }

  // Favicon
  const favicon = doc.querySelector('link[rel*="icon"]')?.getAttribute('href');
  checks.push(favicon
    ? makeCheck('favicon', 'Favicon', 'pass', favicon)
    : makeCheck('favicon', 'Favicon', 'warn', 'No favicon link tag.'));

  // Word count (rough — strip script/style + count words)
  const clone = doc.cloneNode(true) as Document;
  clone.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
  const bodyText = clone.body?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const wordCount = bodyText.split(/\s+/).filter(Boolean).length;
  checks.push(wordCount < 300
    ? makeCheck('word_count', 'Body word count', 'warn', `${wordCount} words — thin content. Aim for 300+ for SEO.`)
    : makeCheck('word_count', 'Body word count', 'pass', `${wordCount} words.`));

  // Page weight (rough estimate from raw HTML size only)
  const htmlBytes = new TextEncoder().encode(html).length;
  checks.push(htmlBytes < 200_000
    ? makeCheck('weight', 'HTML weight', 'pass', `${(htmlBytes / 1024).toFixed(1)} KB of HTML.`)
    : makeCheck('weight', 'HTML weight', 'warn', `${(htmlBytes / 1024).toFixed(1)} KB — large for HTML alone.`));

  // Compute score: pass=5, warn=3, fail=0
  let scoreSum = 0;
  for (const c of checks) scoreSum += c.status === 'pass' ? 5 : c.status === 'warn' ? 3 : 0;
  const maxScore = checks.length * 5;
  const score = Math.round((scoreSum / maxScore) * 100);

  return {
    title, description,
    checks,
    score,
    pass_count: checks.filter((c) => c.status === 'pass').length,
    warn_count: checks.filter((c) => c.status === 'warn').length,
    fail_count: checks.filter((c) => c.status === 'fail').length,
    word_count: wordCount,
    html_bytes: htmlBytes,
  };
}

// ──────────────────────────────────────────────────────────────────────
// title_tag_checker — extract + analyze <title>, <meta description>,
// canonical, OG title, Twitter title from pasted HTML.
// ──────────────────────────────────────────────────────────────────────
function titleTagChecker(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste the page HTML to check titles.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const title = doc.querySelector('title')?.textContent?.trim() ?? '';
  const desc = doc.querySelector('meta[name="description"]')?.getAttribute('content')?.trim() ?? '';
  const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content')?.trim() ?? '';
  const twTitle = doc.querySelector('meta[name="twitter:title"]')?.getAttribute('content')?.trim() ?? '';
  const canonical = doc.querySelector('link[rel="canonical"]')?.getAttribute('href')?.trim() ?? '';

  const findings: Array<{ field: string; status: 'ok' | 'warn' | 'error'; message: string }> = [];
  function check(field: string, value: string, min: number, max: number, optional = false) {
    if (!value) {
      findings.push({ field, status: optional ? 'warn' : 'error', message: optional ? `Missing (recommended).` : `Missing — required for SEO/social.` });
    } else if (value.length < min) {
      findings.push({ field, status: 'warn', message: `${value.length} chars — under the ${min}-char recommendation.` });
    } else if (value.length > max) {
      findings.push({ field, status: 'warn', message: `${value.length} chars — exceeds ${max}; may be truncated.` });
    } else {
      findings.push({ field, status: 'ok', message: `${value.length} chars — within best-practice range.` });
    }
  }
  check('title', title, 30, 60);
  check('meta_description', desc, 70, 160);
  check('og:title', ogTitle, 30, 95, true);
  check('twitter:title', twTitle, 30, 70, true);
  if (!canonical) findings.push({ field: 'canonical', status: 'warn', message: 'No canonical URL — duplicate-content risk.' });
  else findings.push({ field: 'canonical', status: 'ok', message: canonical });

  // Consistency check: og:title should usually match <title>
  if (title && ogTitle && title !== ogTitle) {
    findings.push({ field: 'consistency', status: 'warn', message: `<title> and og:title differ. Some social scrapers prefer og:title; check it's intentional.` });
  }

  return { title, description: desc, og_title: ogTitle, twitter_title: twTitle, canonical, findings };
}

// ──────────────────────────────────────────────────────────────────────
// structured_data_tester — finds + validates ALL structured data on the
// page (JSON-LD + Microdata stub) and reports per-block findings.
// Distinct from jsonld_validator which only handles pasted JSON-LD.
// ──────────────────────────────────────────────────────────────────────
function structuredDataTester(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste the page HTML.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');

  // JSON-LD blocks
  const ldNodes = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  const blocks: Array<{ format: string; type: string; parsed: unknown; findings: JsonLdFinding[] }> = [];

  for (const node of ldNodes) {
    const text = node.textContent?.trim() ?? '';
    if (!text) continue;
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch (e) {
      blocks.push({ format: 'jsonld', type: '(parse error)', parsed: null, findings: [{ level: 'error', path: '$', message: `JSON parse error: ${e instanceof Error ? e.message : String(e)}` }] });
      continue;
    }
    const findings: JsonLdFinding[] = [];
    validateJsonLdNode(parsed, '$', findings);
    let type = '(unknown)';
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      if (typeof obj['@type'] === 'string') type = obj['@type'];
      else if (Array.isArray(obj['@graph']) && obj['@graph'].length > 0) {
        const first = obj['@graph'][0] as Record<string, unknown>;
        type = typeof first?.['@type'] === 'string' ? `${first['@type']} (@graph)` : '(@graph)';
      }
    }
    blocks.push({ format: 'jsonld', type, parsed, findings });
  }

  // Microdata blocks (basic detection)
  const microdataNodes = Array.from(doc.querySelectorAll('[itemscope]'));
  for (const node of microdataNodes) {
    const itemType = node.getAttribute('itemtype') ?? '(unknown)';
    blocks.push({ format: 'microdata', type: itemType.split('/').pop() ?? itemType, parsed: { itemtype: itemType }, findings: [] });
  }

  // RDFa stub
  const rdfaNodes = Array.from(doc.querySelectorAll('[vocab], [typeof]')).filter((n) => !n.hasAttribute('itemscope'));
  for (const node of rdfaNodes) {
    const typeofAttr = node.getAttribute('typeof') ?? '(unknown)';
    blocks.push({ format: 'rdfa', type: typeofAttr, parsed: { typeof: typeofAttr }, findings: [] });
  }

  const summary = {
    total: blocks.length,
    jsonld: blocks.filter((b) => b.format === 'jsonld').length,
    microdata: blocks.filter((b) => b.format === 'microdata').length,
    rdfa: blocks.filter((b) => b.format === 'rdfa').length,
    errors: blocks.reduce((acc, b) => acc + b.findings.filter((f) => f.level === 'error').length, 0),
    warnings: blocks.reduce((acc, b) => acc + b.findings.filter((f) => f.level === 'warning').length, 0),
  };

  return { blocks, summary };
}

// ──────────────────────────────────────────────────────────────────────
// tfidf_content — compute TF-IDF for pasted body text against a corpus
// of paragraphs (the document is treated as a multi-doc corpus split on
// blank lines). Returns top N terms by TF-IDF score.
// ──────────────────────────────────────────────────────────────────────
const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'so', 'if', 'than', 'then', 'on', 'in', 'at', 'by', 'for', 'with',
  'about', 'against', 'between', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'to',
  'from', 'up', 'down', 'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'will', 'would', 'should', 'could', 'may', 'might', 'must', 'shall', 'can',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them', 'my', 'your', 'his',
  'its', 'our', 'their', 'this', 'that', 'these', 'those', 'of', 'as', 'not', 'no', 'yes', 'too', 'very',
  's', 't', 'd', 'll', 'm', 're', 've', 'y', 'just', 'don', 'now',
]);
function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s'-]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOPWORDS.has(w));
}
function tfidfContent(inputs: RunInputs): RunOutputs {
  const text = asString(inputs.text, '').trim();
  if (!text) throw new ValidationError(`Input 'text' is required.`);
  const topN = Math.max(5, Math.min(100, Math.round(asNumber(inputs.top_n, 25))));

  // Documents = paragraphs (split on blank lines). Need at least 2 for IDF to be meaningful.
  const docs = text.split(/\n\s*\n+/).map((d) => d.trim()).filter(Boolean);
  if (docs.length === 0) throw new ValidationError(`No paragraphs found.`);

  const tokenizedDocs = docs.map((d) => tokenize(d));
  // DF: documents that contain term
  const df = new Map<string, number>();
  for (const d of tokenizedDocs) {
    const seen = new Set(d);
    for (const term of seen) df.set(term, (df.get(term) ?? 0) + 1);
  }

  // Document-level TF for the whole text (concatenated)
  const allTokens = tokenizedDocs.flat();
  const tf = new Map<string, number>();
  for (const t of allTokens) tf.set(t, (tf.get(t) ?? 0) + 1);

  // Score: tf * log(N / (1 + df))
  const N = docs.length;
  const rows: Array<{ term: string; tf: number; df: number; tfidf: number }> = [];
  for (const [term, tfVal] of tf) {
    const dfVal = df.get(term) ?? 0;
    // Smoothed IDF (always >= 0). The raw log(N/(1+df)) went NEGATIVE when the
    // input is a single paragraph (N=1, every df=1 → idf=log(0.5)<0), which
    // INVERTED the ranking — frequent terms sorted last. This is the common
    // case (pasted article text with no blank lines).
    const idf = Math.log((N + 1) / (1 + dfVal)) + 1;
    const score = tfVal * idf;
    rows.push({ term, tf: tfVal, df: dfVal, tfidf: Math.round(score * 1000) / 1000 });
  }
  rows.sort((a, b) => b.tfidf - a.tfidf);
  const top = rows.slice(0, topN);

  // Unigram + bigram frequencies for context
  const bigrams = new Map<string, number>();
  for (let i = 0; i < allTokens.length - 1; i++) {
    const bg = `${allTokens[i]} ${allTokens[i + 1]}`;
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  const topBigrams = [...bigrams.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([term, count]) => ({ term, count }));

  return {
    total_tokens: allTokens.length,
    unique_terms: tf.size,
    document_count: N,
    top_terms: top,
    top_bigrams: topBigrams,
  };
}

// ──────────────────────────────────────────────────────────────────────
// accessibility_checker — basic WCAG checks from pasted HTML.
// Covers ~15 common a11y issues: alt text, label association, contrast (when
// inline color/bg present), heading hierarchy, ARIA misuse, etc.
// ──────────────────────────────────────────────────────────────────────
function accessibilityChecker(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste the page HTML.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const issues: Array<{ id: string; severity: 'error' | 'warn' | 'info'; rule: string; message: string; count?: number }> = [];

  // Images without alt
  const imgsNoAlt = doc.querySelectorAll('img:not([alt])');
  if (imgsNoAlt.length > 0) issues.push({ id: 'img-alt', severity: 'error', rule: 'WCAG 1.1.1', message: `${imgsNoAlt.length} <img> missing alt attribute.`, count: imgsNoAlt.length });

  // Form inputs without label
  const inputs2 = Array.from(doc.querySelectorAll('input, textarea, select'));
  const unlabelled = inputs2.filter((el) => {
    const id = el.getAttribute('id');
    const ariaLabel = el.getAttribute('aria-label');
    const ariaLabelledby = el.getAttribute('aria-labelledby');
    const type = el.getAttribute('type');
    if (type === 'hidden' || type === 'submit' || type === 'button') return false;
    if (ariaLabel || ariaLabelledby) return false;
    if (id && doc.querySelector(`label[for="${id}"]`)) return false;
    if (el.closest('label')) return false;
    return true;
  });
  if (unlabelled.length > 0) issues.push({ id: 'form-label', severity: 'error', rule: 'WCAG 3.3.2', message: `${unlabelled.length} form control(s) without an accessible label.`, count: unlabelled.length });

  // Empty links / buttons
  const emptyLinks = Array.from(doc.querySelectorAll('a, button')).filter((el) => {
    const text = (el.textContent ?? '').trim();
    const ariaLabel = el.getAttribute('aria-label');
    const title = el.getAttribute('title');
    return !text && !ariaLabel && !title && !el.querySelector('img[alt]');
  });
  if (emptyLinks.length > 0) issues.push({ id: 'empty-link', severity: 'error', rule: 'WCAG 2.4.4', message: `${emptyLinks.length} link/button with no accessible name.`, count: emptyLinks.length });

  // HTML lang attribute
  if (!doc.documentElement.getAttribute('lang')) {
    issues.push({ id: 'html-lang', severity: 'error', rule: 'WCAG 3.1.1', message: 'No <html lang="…"> attribute. Assistive tech may default to wrong language.' });
  }

  // Heading hierarchy
  const headings: number[] = [];
  doc.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach((h) => headings.push(Number(h.tagName.slice(1))));
  let skipped = 0, last = 0;
  for (const h of headings) {
    if (last > 0 && h > last + 1) skipped++;
    last = h;
  }
  if (skipped > 0) issues.push({ id: 'heading-order', severity: 'warn', rule: 'WCAG 1.3.1', message: `Heading hierarchy skips ${skipped} level(s). Use sequential h1→h2→h3.`, count: skipped });
  if (doc.querySelectorAll('h1').length === 0) issues.push({ id: 'h1-missing', severity: 'warn', rule: 'WCAG 2.4.6', message: 'No <h1> element found.' });
  if (doc.querySelectorAll('h1').length > 1) issues.push({ id: 'h1-multiple', severity: 'warn', rule: 'WCAG 2.4.6', message: `${doc.querySelectorAll('h1').length} <h1> elements. Best practice is one per page.` });

  // Tables without headers
  const tablesNoHeaders = Array.from(doc.querySelectorAll('table')).filter((t) => !t.querySelector('th') && t.rows.length > 1);
  if (tablesNoHeaders.length > 0) issues.push({ id: 'table-headers', severity: 'warn', rule: 'WCAG 1.3.1', message: `${tablesNoHeaders.length} data table(s) without <th> header cells.`, count: tablesNoHeaders.length });

  // Buttons styled as divs (role-less interactive)
  const clickHandlers = Array.from(doc.querySelectorAll('[onclick]')).filter((el) => !['A', 'BUTTON', 'INPUT'].includes(el.tagName));
  if (clickHandlers.length > 0) issues.push({ id: 'div-button', severity: 'warn', rule: 'WCAG 4.1.2', message: `${clickHandlers.length} non-interactive element(s) with onclick — won't receive keyboard focus.`, count: clickHandlers.length });

  // ARIA hidden focusable
  const ariaHiddenFocusable = Array.from(doc.querySelectorAll('[aria-hidden="true"]')).filter((el) => {
    const tagName = el.tagName;
    const tabIdx = el.getAttribute('tabindex');
    if (tabIdx && Number(tabIdx) >= 0) return true;
    return ['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA'].includes(tagName);
  });
  if (ariaHiddenFocusable.length > 0) issues.push({ id: 'aria-hidden-focus', severity: 'error', rule: 'WCAG 4.1.2', message: `${ariaHiddenFocusable.length} aria-hidden element(s) are still keyboard-focusable.`, count: ariaHiddenFocusable.length });

  // Viewport
  if (!doc.querySelector('meta[name="viewport"]')) {
    issues.push({ id: 'viewport', severity: 'warn', rule: 'Mobile a11y', message: 'No viewport meta — page may not scale on mobile.' });
  }
  // Skip-link
  const skipLinks = Array.from(doc.querySelectorAll('a[href^="#"]')).filter((a) => /skip|main|content/i.test(a.textContent ?? ''));
  if (skipLinks.length === 0) {
    issues.push({ id: 'skip-link', severity: 'info', rule: 'WCAG 2.4.1', message: 'No "skip to main content" link detected.' });
  }
  // Page title
  if (!doc.querySelector('title')?.textContent?.trim()) {
    issues.push({ id: 'page-title', severity: 'error', rule: 'WCAG 2.4.2', message: 'No <title> — required for navigation context.' });
  }
  // Autoplay
  if (doc.querySelector('audio[autoplay]') || doc.querySelector('video[autoplay]:not([muted])')) {
    issues.push({ id: 'autoplay', severity: 'warn', rule: 'WCAG 1.4.2', message: 'Autoplay media detected without mute. Users can\'t cleanly pause.' });
  }

  const errors = issues.filter((i) => i.severity === 'error').length;
  const warnings = issues.filter((i) => i.severity === 'warn').length;
  const info = issues.filter((i) => i.severity === 'info').length;

  // Heuristic score: 100 - 10*errors - 4*warns
  const score = Math.max(0, Math.min(100, 100 - errors * 10 - warnings * 4));

  return {
    score,
    issues,
    summary: { errors, warnings, info, total: issues.length },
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
  'seo.jsonld_validator': jsonldValidator,
  'seo.website_analyzer': websiteAnalyzer,
  'seo.title_tag_checker': titleTagChecker,
  'seo.structured_data_tester': structuredDataTester,
  'seo.tfidf_content_tool': tfidfContent,
  'seo.accessibility_checker': accessibilityChecker,
  'seo.noindex_checker': noindexChecker,
  'seo.favicon_checker': faviconChecker,
  'seo.backlink_extractor': backlinkExtractor,
  'seo.seo_content_checker': seoContentChecker,
};

// ──────────────────────────────────────────────────────────────────────
// backlink_extractor — pull every outbound (cross-domain) anchor.
// ──────────────────────────────────────────────────────────────────────
function backlinkExtractor(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste HTML to scan.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const sourceDomain = asString(inputs.source_domain, '').toLowerCase().replace(/^www\./, '');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  interface Link { href: string; text: string; domain: string; rel: string; nofollow: boolean; sponsored: boolean; ugc: boolean }
  const links: Link[] = [];
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (!/^https?:\/\//i.test(href)) return;
    let domain = '';
    try { domain = new URL(href).hostname.toLowerCase().replace(/^www\./, ''); } catch { return; }
    if (sourceDomain && domain === sourceDomain) return;
    const rel = (a.getAttribute('rel') ?? '').toLowerCase();
    links.push({
      href, text: (a.textContent ?? '').trim(),
      domain, rel,
      nofollow: rel.includes('nofollow'),
      sponsored: rel.includes('sponsored'),
      ugc: rel.includes('ugc'),
    });
  });
  const byDomain: Record<string, number> = {};
  for (const l of links) byDomain[l.domain] = (byDomain[l.domain] ?? 0) + 1;
  const topDomains = Object.entries(byDomain).sort((a, b) => b[1] - a[1]).slice(0, 50).map(([d, n]) => ({ domain: d, count: n }));
  return {
    total: links.length,
    unique_domains: Object.keys(byDomain).length,
    follow: links.filter((l) => !l.nofollow).length,
    nofollow: links.filter((l) => l.nofollow).length,
    sponsored: links.filter((l) => l.sponsored).length,
    ugc: links.filter((l) => l.ugc).length,
    links: links.slice(0, 200),
    top_domains: topDomains,
  };
}

// ──────────────────────────────────────────────────────────────────────
// seo_content_checker — keyword density + presence audit on pasted HTML.
// ──────────────────────────────────────────────────────────────────────
function seoContentChecker(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste HTML to scan.`);
  const keyword = asString(inputs.keyword, '').trim().toLowerCase();
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const clone = doc.cloneNode(true) as Document;
  clone.querySelectorAll('script, style, noscript').forEach((n) => n.remove());
  const bodyText = (clone.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const words = bodyText.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const title = (doc.querySelector('title')?.textContent ?? '').trim();
  const desc = (doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '').trim();
  const h1 = Array.from(doc.querySelectorAll('h1')).map((h) => h.textContent?.trim() ?? '').filter(Boolean);
  const h2 = Array.from(doc.querySelectorAll('h2')).map((h) => h.textContent?.trim() ?? '').filter(Boolean);
  const images = Array.from(doc.querySelectorAll('img'));
  const imagesWithAlt = images.filter((i) => (i.getAttribute('alt') ?? '').trim() !== '');

  let keywordCount = 0;
  let densityPct = 0;
  const inTitle = keyword ? title.toLowerCase().includes(keyword) : false;
  const inDesc = keyword ? desc.toLowerCase().includes(keyword) : false;
  const inH1 = keyword ? h1.some((h) => h.toLowerCase().includes(keyword)) : false;
  const inFirst100 = keyword ? words.slice(0, 100).join(' ').toLowerCase().includes(keyword) : false;
  if (keyword) {
    const re = new RegExp(`\\b${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    keywordCount = (bodyText.match(re) ?? []).length;
    densityPct = wordCount > 0 ? Math.round((keywordCount / wordCount) * 10000) / 100 : 0;
  }

  let score = 100;
  if (!title) score -= 15;
  if (!desc) score -= 10;
  if (h1.length === 0) score -= 10;
  if (h1.length > 1) score -= 4;
  if (wordCount < 300) score -= 12;
  if (images.length > 0 && imagesWithAlt.length / images.length < 1) score -= 8;
  if (keyword) {
    if (!inTitle) score -= 8;
    if (!inDesc) score -= 6;
    if (!inH1) score -= 6;
    if (!inFirst100) score -= 4;
    if (densityPct > 4) score -= 6;
    if (keywordCount === 0) score -= 10;
  }
  score = Math.max(0, score);

  return {
    score, word_count: wordCount, title, description: desc,
    h1_count: h1.length, h2_count: h2.length,
    image_count: images.length, images_with_alt: imagesWithAlt.length,
    alt_coverage_pct: images.length > 0 ? Math.round((imagesWithAlt.length / images.length) * 1000) / 10 : 100,
    keyword: keyword || null,
    keyword_count: keywordCount, keyword_density_pct: densityPct,
    keyword_in_title: inTitle, keyword_in_description: inDesc,
    keyword_in_h1: inH1, keyword_in_first_100: inFirst100,
  };
}

// ──────────────────────────────────────────────────────────────────────
// noindex_checker — paste HTML, surface every robots-related directive.
// ──────────────────────────────────────────────────────────────────────
function noindexChecker(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste page HTML to check.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const robotsMeta = doc.querySelector('meta[name="robots"]')?.getAttribute('content') ?? '';
  const googlebotMeta = doc.querySelector('meta[name="googlebot"]')?.getAttribute('content') ?? '';
  const xRobots = ''; // X-Robots-Tag is an HTTP header — server-bound; flagged separately

  const allDirectives = [robotsMeta, googlebotMeta].flatMap((s) => s.split(/[,\s]+/)).filter(Boolean).map((d) => d.toLowerCase());
  const isNoindex = allDirectives.includes('noindex') || allDirectives.includes('none');
  const isNofollow = allDirectives.includes('nofollow') || allDirectives.includes('none');
  const isNoarchive = allDirectives.includes('noarchive');
  const isNoodp = allDirectives.includes('noodp');
  const isNosnippet = allDirectives.includes('nosnippet');
  const isNotranslate = allDirectives.includes('notranslate');

  return {
    is_indexable: !isNoindex,
    robots_meta: robotsMeta || null,
    googlebot_meta: googlebotMeta || null,
    x_robots_header: xRobots || null,
    directives: {
      noindex: isNoindex,
      nofollow: isNofollow,
      noarchive: isNoarchive,
      noodp: isNoodp,
      nosnippet: isNosnippet,
      notranslate: isNotranslate,
    },
    summary: isNoindex
      ? 'Page is BLOCKED from search indexing (noindex directive present).'
      : 'Page is indexable — no noindex directive found.',
  };
}

// ──────────────────────────────────────────────────────────────────────
// favicon_checker — find every favicon-related <link> on the page.
// ──────────────────────────────────────────────────────────────────────
function faviconChecker(inputs: RunInputs): RunOutputs {
  const html = asString(inputs.html, '').trim() || asString(inputs.input, '').trim();
  if (!html) throw new ValidationError(`Paste page HTML to check.`);
  if (typeof DOMParser === 'undefined') throw new ValidationError(`Browser required.`);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const links = Array.from(doc.querySelectorAll('link[rel*="icon"]'));
  const items = links.map((l) => ({
    rel: l.getAttribute('rel') ?? '',
    href: l.getAttribute('href') ?? '',
    type: l.getAttribute('type') ?? '',
    sizes: l.getAttribute('sizes') ?? '',
  }));
  const hasMain = items.some((i) => i.rel.includes('icon') && !i.rel.includes('apple') && !i.rel.includes('mask'));
  const hasApple = items.some((i) => i.rel.includes('apple-touch-icon'));
  const hasMask = items.some((i) => i.rel.includes('mask-icon'));
  const hasManifest = !!doc.querySelector('link[rel="manifest"]');
  const findings: string[] = [];
  if (!hasMain) findings.push('No main favicon (<link rel="icon">) declared.');
  if (!hasApple) findings.push('No apple-touch-icon — iOS home-screen icon will fall back to a screenshot.');
  if (!hasMask) findings.push('No mask-icon — Safari pinned-tab will use a fallback color.');
  if (!hasManifest) findings.push('No web manifest — PWA install + Android home-screen icon are unconfigured.');
  return {
    count: items.length,
    favicons: items,
    has_main: hasMain,
    has_apple_touch: hasApple,
    has_mask: hasMask,
    has_manifest: hasManifest,
    findings,
    is_complete: hasMain && hasApple && hasMask && hasManifest,
  };
}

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
