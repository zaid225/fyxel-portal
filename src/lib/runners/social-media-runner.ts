// Social media runner (RUNNER-social-media-runner — phase-5).
//
// Dispatches 6 pure-JS social media tools. Templated content + count
// math; no canvas (those tools are image-bound and stay todo).
//
// Tools shipped:
//   1. social_media.twitter_character_counter    — exact tweet length per Twitter X spec
//   2. social_media.instagram_bio_counter        — IG bio counter (150 chars)
//   3. social_media.tweet_threading_helper       — split long text into tweet thread
//   4. social_media.linkedin_unicode_formatter   — bold/italic via Unicode math chars
//   5. social_media.tweet_generator              — hashtag/mention scaffolding for a draft
//   6. social_media.whatsapp_chat_generator      — mock chat export (.txt format)

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'ValidationError'; }
}
class NotImplementedError extends Error {
  constructor(message: string) { super(message); this.name = 'NotImplementedError'; }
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

// ──────────────────────────────────────────────────────────────────────
// 1. twitter_character_counter
//
// Twitter counts characters with a weighted scheme: URLs always count as
// 23 chars (regardless of actual length); most chars count as 1; some
// East Asian / extended Unicode chars count as 2. Total cap: 280.
//
// This implementation approximates that closely:
//   - Replace URLs with 23 placeholder chars before counting.
//   - twitter-text v3 weighting: every code point weighs 2, EXCEPT the ranges
//     below (Latin/common scripts + a few punctuation blocks) which weigh 1.
//     So emoji, CJK, and most non-Latin scripts correctly count as 2.
// ──────────────────────────────────────────────────────────────────────
const URL_RX_T = /\b(?:https?:\/\/|www\.)[^\s<>"'`{}|\\^[\]]+/gi;
function isWide(cp: number): boolean {
  // Returns true when the code point weighs 2. Per the official twitter-text v3
  // config, the DEFAULT weight is 2; these ranges are the weight-1 exceptions.
  // The old table had this inverted (only CJK/Hangul weighed 2), so emoji and
  // scripts like Ethiopic/Khmer/Runic were UNDERcounted → tweets reported under
  // the 280 limit that X would actually reject.
  const weight1 =
    (cp >= 0x0000 && cp <= 0x10ff) ||
    (cp >= 0x2000 && cp <= 0x200d) ||
    (cp >= 0x2010 && cp <= 0x201f) ||
    (cp >= 0x2032 && cp <= 0x2037);
  return !weight1;
}
function twitterCharacterCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const max = Math.floor(asNumber(inputs.max, 280));
  const normalized = text.replace(URL_RX_T, () => 'X'.repeat(23));
  let weighted = 0;
  for (const ch of normalized) {
    const cp = ch.codePointAt(0)!;
    weighted += isWide(cp) ? 2 : 1;
  }
  const codePoints = [...text].length;
  return {
    weighted_count: weighted,
    code_points: codePoints,
    raw_length: text.length,
    remaining: max - weighted,
    over_limit: weighted > max,
    limit: max,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 2. instagram_bio_counter — 150 char cap (counted by code points).
// ──────────────────────────────────────────────────────────────────────
function instagramBioCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const max = Math.floor(asNumber(inputs.max, 150));
  const codePoints = [...text].length;
  const newlines = (text.match(/\n/g) ?? []).length;
  return {
    code_points: codePoints,
    raw_length: text.length,
    newlines,
    remaining: max - codePoints,
    over_limit: codePoints > max,
    limit: max,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 3. tweet_threading_helper — split long text into tweets that respect
//    Twitter's 280-weighted-char limit. Splits on sentence boundary
//    where possible, falls back to word boundary, then hard cut.
// ──────────────────────────────────────────────────────────────────────
function weightedLength(s: string): number {
  let w = 0;
  for (const ch of s) w += isWide(ch.codePointAt(0)!) ? 2 : 1;
  return w;
}
function tweetThreadingHelper(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const max = Math.floor(asNumber(inputs.max, 280));
  const numberThread = inputs.number_thread !== false;

  // Estimate counter suffix length (" N/MMM") so chunks leave room for it.
  // We'll compute the real suffix per chunk after the initial pass.
  const reserveForCounter = numberThread ? 10 : 0;
  const budget = Math.max(20, max - reserveForCounter);

  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 0);
  const chunks: string[] = [];
  let current = '';
  for (const sent of sentences) {
    if (weightedLength(current + ' ' + sent) <= budget) {
      current = current ? `${current} ${sent}` : sent;
    } else {
      if (current) chunks.push(current);
      if (weightedLength(sent) <= budget) {
        current = sent;
      } else {
        // Sentence itself is too long; split on words.
        const words = sent.split(/\s+/);
        let part = '';
        for (const w of words) {
          if (weightedLength(part + ' ' + w) <= budget) {
            part = part ? `${part} ${w}` : w;
          } else {
            if (part) chunks.push(part);
            part = w;
          }
        }
        current = part;
      }
    }
  }
  if (current) chunks.push(current);

  // Append " N/total" suffix if requested.
  const total = chunks.length;
  const finalChunks = numberThread
    ? chunks.map((c, i) => `${c} ${i + 1}/${total}`)
    : chunks;
  return {
    tweets: finalChunks,
    count: finalChunks.length,
    max_weighted: max,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 4. linkedin_unicode_formatter — converts ASCII bold/italic markup
//    into Unicode mathematical alphanumeric chars that render as styled
//    text in any text field (LinkedIn posts, Notion, even WhatsApp).
// ──────────────────────────────────────────────────────────────────────
const BOLD_BASE_UPPER = 0x1D400 - 0x41;
const BOLD_BASE_LOWER = 0x1D41A - 0x61;
const ITALIC_BASE_UPPER = 0x1D434 - 0x41;
const ITALIC_BASE_LOWER = 0x1D44E - 0x61;
const BOLD_ITALIC_BASE_UPPER = 0x1D468 - 0x41;
const BOLD_ITALIC_BASE_LOWER = 0x1D482 - 0x61;
const BOLD_DIGITS_BASE = 0x1D7CE - 0x30;
function mapChar(ch: string, style: 'bold' | 'italic' | 'bold_italic'): string {
  const cp = ch.codePointAt(0)!;
  if (cp >= 0x41 && cp <= 0x5A) {
    if (style === 'bold') return String.fromCodePoint(BOLD_BASE_UPPER + cp);
    if (style === 'italic') return String.fromCodePoint(ITALIC_BASE_UPPER + cp);
    return String.fromCodePoint(BOLD_ITALIC_BASE_UPPER + cp);
  }
  if (cp >= 0x61 && cp <= 0x7A) {
    if (style === 'bold') return String.fromCodePoint(BOLD_BASE_LOWER + cp);
    if (style === 'italic') return String.fromCodePoint(ITALIC_BASE_LOWER + cp);
    return String.fromCodePoint(BOLD_ITALIC_BASE_LOWER + cp);
  }
  if (style === 'bold' && cp >= 0x30 && cp <= 0x39) {
    return String.fromCodePoint(BOLD_DIGITS_BASE + cp);
  }
  return ch;
}
function styleText(s: string, style: 'bold' | 'italic' | 'bold_italic'): string {
  let out = '';
  for (const ch of s) out += mapChar(ch, style);
  return out;
}
function linkedinUnicodeFormatter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  // Markdown-ish: **bold**, *italic*, ***bold italic***.
  let out = text;
  // bold-italic ***x*** first (longest match)
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, (_m, s) => styleText(s, 'bold_italic'));
  out = out.replace(/\*\*([^*]+)\*\*/g, (_m, s) => styleText(s, 'bold'));
  out = out.replace(/\*([^*]+)\*/g, (_m, s) => styleText(s, 'italic'));
  return { formatted: out };
}

// ──────────────────────────────────────────────────────────────────────
// 5. tweet_generator — scaffold a tweet given draft + hashtags + mentions.
// ──────────────────────────────────────────────────────────────────────
function tweetGenerator(inputs: RunInputs): RunOutputs {
  const draft = requireString(inputs, 'draft');
  const hashtagsRaw = asString(inputs.hashtags, '');
  const mentionsRaw = asString(inputs.mentions, '');
  const hashtags = hashtagsRaw.split(/[,\s]+/)
    .map((h) => h.trim().replace(/^#?/, '#'))
    .filter((h) => h.length > 1);
  const mentions = mentionsRaw.split(/[,\s]+/)
    .map((m) => m.trim().replace(/^@?/, '@'))
    .filter((m) => m.length > 1);
  const parts = [draft.trim()];
  if (mentions.length > 0) parts.push(mentions.join(' '));
  if (hashtags.length > 0) parts.push(hashtags.join(' '));
  const tweet = parts.join('\n\n');
  return {
    tweet,
    weighted_count: weightedLength(tweet.replace(URL_RX_T, () => 'X'.repeat(23))),
    hashtags,
    mentions,
  };
}

// ──────────────────────────────────────────────────────────────────────
// 6. whatsapp_chat_generator — produces a WhatsApp export-format string
//    given a list of messages. Pure templating.
// ──────────────────────────────────────────────────────────────────────
function pad2(n: number): string { return String(n).padStart(2, '0'); }
function whatsappChatGenerator(inputs: RunInputs): RunOutputs {
  const messagesRaw = inputs.messages;
  if (!Array.isArray(messagesRaw)) {
    throw new ValidationError(`Input 'messages' must be an array of { sender, text, time? } objects`);
  }
  const baseTime = asString(inputs.base_time, '');
  let cursor = baseTime ? new Date(baseTime) : new Date();
  if (isNaN(cursor.getTime())) cursor = new Date();
  const lines: string[] = [];
  for (const raw of messagesRaw) {
    if (!raw || typeof raw !== 'object') continue;
    const m = raw as Record<string, unknown>;
    const sender = typeof m.sender === 'string' ? m.sender : 'User';
    const text = typeof m.text === 'string' ? m.text : '';
    const time = typeof m.time === 'string' ? new Date(m.time) : null;
    const t = time && !isNaN(time.getTime()) ? time : cursor;
    const stamp = `${pad2(t.getDate())}/${pad2(t.getMonth() + 1)}/${t.getFullYear()}, ${pad2(t.getHours())}:${pad2(t.getMinutes())}`;
    lines.push(`${stamp} - ${sender}: ${text}`);
    if (!time) cursor = new Date(cursor.getTime() + 60_000); // advance 1 min
  }
  const chat = lines.join('\n');
  return { chat, line_count: lines.length };
}

// ──────────────────────────────────────────────────────────────────────
// 7. youtube_thumbnail_grabber — URL builder for img.youtube.com.
// ──────────────────────────────────────────────────────────────────────
const YT_PATTERNS = [
  /youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})/,
  /youtu\.be\/([A-Za-z0-9_-]{11})/,
  /youtube\.com\/shorts\/([A-Za-z0-9_-]{11})/,
  /youtube\.com\/embed\/([A-Za-z0-9_-]{11})/,
];
function youtubeThumbnailGrabber(inputs: RunInputs): RunOutputs {
  const input = requireString(inputs, 'url').trim();
  let videoId: string | null = null;
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) videoId = input;
  else {
    for (const rx of YT_PATTERNS) {
      const m = input.match(rx);
      if (m) { videoId = m[1]!; break; }
    }
  }
  if (!videoId) throw new ValidationError(`Could not extract YouTube video ID from '${input}'. Provide a youtube.com / youtu.be / shorts URL or an 11-character video ID.`);
  return {
    video_id: videoId,
    thumbnails: {
      maxres: `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`,
      hq: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      mq: `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`,
      sd: `https://img.youtube.com/vi/${videoId}/sddefault.jpg`,
      default: `https://img.youtube.com/vi/${videoId}/default.jpg`,
    },
  };
}

// ──────────────────────────────────────────────────────────────────────
// 8. social_image_resizer — emit platform-preset spec table.
//    Pure metadata (the actual canvas resize happens in the page UI
//    which lazy-loads the image-canvas-runner's image_resize handler).
// ──────────────────────────────────────────────────────────────────────
interface SocialPreset { platform: string; aspect: string; width: number; height: number; }
const SOCIAL_PRESETS: SocialPreset[] = [
  { platform: 'Instagram Post (square)', aspect: '1:1', width: 1080, height: 1080 },
  { platform: 'Instagram Portrait', aspect: '4:5', width: 1080, height: 1350 },
  { platform: 'Instagram Story', aspect: '9:16', width: 1080, height: 1920 },
  { platform: 'Twitter / X In-Stream', aspect: '16:9', width: 1200, height: 675 },
  { platform: 'Twitter / X Header', aspect: '3:1', width: 1500, height: 500 },
  { platform: 'Facebook Post', aspect: '1.91:1', width: 1200, height: 630 },
  { platform: 'Facebook Cover', aspect: '2.7:1', width: 820, height: 312 },
  { platform: 'LinkedIn Post', aspect: '1.91:1', width: 1200, height: 627 },
  { platform: 'LinkedIn Cover', aspect: '4:1', width: 1584, height: 396 },
  { platform: 'YouTube Thumbnail', aspect: '16:9', width: 1280, height: 720 },
  { platform: 'TikTok Video', aspect: '9:16', width: 1080, height: 1920 },
  { platform: 'Pinterest Pin', aspect: '2:3', width: 1000, height: 1500 },
];
function socialImageResizer(_inputs: RunInputs): RunOutputs {
  return { presets: SOCIAL_PRESETS, count: SOCIAL_PRESETS.length };
}

// ──────────────────────────────────────────────────────────────────────
// 9. instagram_post_generator / 10. instagram_story_generator
//
// Canvas card with title + subtitle + background color. Width × height
// match the platform spec. Returns PNG data URL.
// ──────────────────────────────────────────────────────────────────────
function buildSocialCard(opts: {
  width: number; height: number;
  title: string; subtitle: string; footer?: string;
  bg: string; fg: string;
}): string {
  if (typeof document === 'undefined') {
    throw new NotImplementedError(`Canvas-based social card requires a browser.`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error(`Canvas 2D unavailable`);
  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, opts.width, opts.height);
  // Title — wrap to fit width.
  ctx.fillStyle = opts.fg;
  ctx.textAlign = 'center';
  const padding = opts.width * 0.08;
  const maxWidth = opts.width - padding * 2;
  const titleSize = Math.floor(opts.width * 0.075);
  const subtitleSize = Math.floor(opts.width * 0.04);
  const footerSize = Math.floor(opts.width * 0.028);
  // Word-wrap title.
  function wrap(text: string, font: string, max: number): string[] {
    ctx!.font = font;
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (ctx!.measureText(candidate).width > max && line) {
        lines.push(line);
        line = w;
      } else line = candidate;
    }
    if (line) lines.push(line);
    return lines;
  }
  const titleLines = wrap(opts.title, `bold ${titleSize}px sans-serif`, maxWidth);
  const subtitleLines = wrap(opts.subtitle, `${subtitleSize}px sans-serif`, maxWidth);
  // Compute total block height.
  const titleBlockH = titleLines.length * (titleSize * 1.2);
  const subtitleBlockH = subtitleLines.length * (subtitleSize * 1.3);
  const gap = opts.height * 0.04;
  const totalH = titleBlockH + (subtitleLines.length > 0 ? gap + subtitleBlockH : 0);
  let y = (opts.height - totalH) / 2 + titleSize;
  ctx.font = `bold ${titleSize}px sans-serif`;
  for (const line of titleLines) {
    ctx.fillText(line, opts.width / 2, y);
    y += titleSize * 1.2;
  }
  if (subtitleLines.length > 0) {
    y += gap - titleSize * 0.2;
    ctx.font = `${subtitleSize}px sans-serif`;
    ctx.globalAlpha = 0.85;
    for (const line of subtitleLines) {
      ctx.fillText(line, opts.width / 2, y);
      y += subtitleSize * 1.3;
    }
    ctx.globalAlpha = 1;
  }
  // Footer at bottom.
  if (opts.footer) {
    ctx.font = `${footerSize}px sans-serif`;
    ctx.globalAlpha = 0.6;
    ctx.fillText(opts.footer, opts.width / 2, opts.height - footerSize * 1.5);
    ctx.globalAlpha = 1;
  }
  return canvas.toDataURL('image/png');
}
function instagramPostGenerator(inputs: RunInputs): RunOutputs {
  const title = requireString(inputs, 'title');
  const subtitle = asString(inputs.subtitle, '');
  const footer = asString(inputs.footer, '');
  const bg = asString(inputs.bg, '#1f2937');
  const fg = asString(inputs.fg, '#ffffff');
  const dataUrl = buildSocialCard({ width: 1080, height: 1080, title, subtitle, footer, bg, fg });
  return { png_data_url: dataUrl, width: 1080, height: 1080, platform: 'Instagram Post (1:1)' };
}
function instagramStoryGenerator(inputs: RunInputs): RunOutputs {
  const title = requireString(inputs, 'title');
  const subtitle = asString(inputs.subtitle, '');
  const footer = asString(inputs.footer, '');
  const bg = asString(inputs.bg, '#1f2937');
  const fg = asString(inputs.fg, '#ffffff');
  const dataUrl = buildSocialCard({ width: 1080, height: 1920, title, subtitle, footer, bg, fg });
  return { png_data_url: dataUrl, width: 1080, height: 1920, platform: 'Instagram Story (9:16)' };
}

// ──────────────────────────────────────────────────────────────────────
// 11. og_multi_platform_preview — echo OG inputs + emit per-platform
//     spec dimensions so the page can render three side-by-side card mocks.
// ──────────────────────────────────────────────────────────────────────
function ogMultiPlatformPreview(inputs: RunInputs): RunOutputs {
  const title = asString(inputs.title, '').trim();
  const description = asString(inputs.description, '').trim();
  const url = asString(inputs.url, '').trim();
  const image = asString(inputs.image, '').trim();
  return {
    title, description, url, image,
    platforms: [
      { name: 'Facebook', card_aspect: '1.91:1', max_title_chars: 88, max_description_chars: 200 },
      { name: 'Twitter / X', card_aspect: '1.91:1', max_title_chars: 70, max_description_chars: 200 },
      { name: 'LinkedIn', card_aspect: '1.91:1', max_title_chars: 70, max_description_chars: 200 },
      { name: 'Slack', card_aspect: 'compact', max_title_chars: 200, max_description_chars: 200 },
    ],
  };
}

// ──────────────────────────────────────────────────────────────────────
// bio_character_counter — multi-platform bio limits with weighted counts.
// Returns per-platform: count, remaining, over_limit. Code-point aware.
// ──────────────────────────────────────────────────────────────────────
const BIO_LIMITS: Array<{ id: string; name: string; limit: number; counter: 'codepoints' | 'graphemes' | 'weighted' }> = [
  { id: 'instagram', name: 'Instagram', limit: 150, counter: 'codepoints' },
  { id: 'twitter', name: 'X / Twitter', limit: 160, counter: 'weighted' },
  { id: 'linkedin_headline', name: 'LinkedIn Headline', limit: 220, counter: 'codepoints' },
  { id: 'linkedin_about', name: 'LinkedIn About', limit: 2600, counter: 'codepoints' },
  { id: 'tiktok', name: 'TikTok', limit: 80, counter: 'codepoints' },
  { id: 'youtube_channel', name: 'YouTube Channel', limit: 1000, counter: 'codepoints' },
  { id: 'facebook_page', name: 'Facebook Page', limit: 255, counter: 'codepoints' },
  { id: 'github', name: 'GitHub', limit: 160, counter: 'codepoints' },
  { id: 'pinterest', name: 'Pinterest', limit: 160, counter: 'codepoints' },
  { id: 'threads', name: 'Threads', limit: 150, counter: 'codepoints' },
];

function bioCharacterCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const codePoints = [...text].length;
  const weighted = weightedLength(text);
  // Grapheme count via Intl.Segmenter when available — collapses emoji ZWJ
  // sequences and combining marks into single user-perceived characters.
  let graphemes = codePoints;
  try {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    graphemes = Array.from(seg.segment(text)).length;
  } catch { /* older runtime — fall back to code points */ }

  const lines = text.split(/\r?\n/).length;
  const words = text.trim().split(/\s+/).filter(Boolean).length;

  const platforms = BIO_LIMITS.map((p) => {
    const count = p.counter === 'weighted' ? weighted : p.counter === 'graphemes' ? graphemes : codePoints;
    return {
      id: p.id, name: p.name, limit: p.limit, count,
      remaining: p.limit - count,
      over_limit: count > p.limit,
      pct: Math.min(100, Math.round((count / p.limit) * 1000) / 10),
    };
  });

  return {
    code_points: codePoints,
    graphemes,
    weighted_length: weighted,
    raw_length: text.length,
    lines,
    words,
    platforms,
  };
}

// ──────────────────────────────────────────────────────────────────────
// caption_character_counter — same shape, post-caption limits + hashtag count.
// ──────────────────────────────────────────────────────────────────────
const CAPTION_LIMITS: Array<{ id: string; name: string; limit: number; counter: 'codepoints' | 'weighted' }> = [
  { id: 'instagram_post', name: 'Instagram Post', limit: 2200, counter: 'codepoints' },
  { id: 'instagram_reel', name: 'Instagram Reel', limit: 2200, counter: 'codepoints' },
  { id: 'twitter_post', name: 'X / Twitter Post', limit: 280, counter: 'weighted' },
  { id: 'twitter_premium', name: 'X Premium', limit: 25000, counter: 'weighted' },
  { id: 'facebook_post', name: 'Facebook Post', limit: 63206, counter: 'codepoints' },
  { id: 'linkedin_post', name: 'LinkedIn Post', limit: 3000, counter: 'codepoints' },
  { id: 'tiktok_caption', name: 'TikTok Caption', limit: 2200, counter: 'codepoints' },
  { id: 'threads', name: 'Threads', limit: 500, counter: 'codepoints' },
  { id: 'youtube_description', name: 'YouTube Description', limit: 5000, counter: 'codepoints' },
  { id: 'pinterest_description', name: 'Pinterest Description', limit: 500, counter: 'codepoints' },
];

function captionCharacterCounter(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const codePoints = [...text].length;
  const weighted = weightedLength(text);
  const hashtags = text.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const mentions = text.match(/@[\p{L}\p{N}_.]+/gu) ?? [];
  const urls = text.match(/https?:\/\/\S+/g) ?? [];
  const emoji = text.match(/\p{Extended_Pictographic}/gu) ?? [];
  const lines = text.split(/\r?\n/).length;
  const words = text.trim().split(/\s+/).filter(Boolean).length;

  const platforms = CAPTION_LIMITS.map((p) => {
    const count = p.counter === 'weighted' ? weighted : codePoints;
    return {
      id: p.id, name: p.name, limit: p.limit, count,
      remaining: p.limit - count,
      over_limit: count > p.limit,
      pct: Math.min(100, Math.round((count / p.limit) * 1000) / 10),
    };
  });

  return {
    code_points: codePoints,
    weighted_length: weighted,
    lines,
    words,
    hashtags: hashtags.slice(0, 50),
    hashtag_count: hashtags.length,
    mentions: mentions.slice(0, 50),
    mention_count: mentions.length,
    url_count: urls.length,
    emoji_count: emoji.length,
    platforms,
  };
}

// ──────────────────────────────────────────────────────────────────────
// fancy_text_generator — convert plain ASCII to multiple Unicode styles.
// Uses code-point offsets into the math/script ranges. Falls back to the
// original character when no mapping exists (digits, punctuation).
// ──────────────────────────────────────────────────────────────────────
// `digit` is the code point for the FIRST digit in the run. For math/fullwidth
// styles that first digit is 0 (base + d is correct). For the circled families
// the range starts at 1 (① = U+2460), so they set `digitOneBased` and give the
// separate `digitZero` code point (⓪ / ⓿) — otherwise every digit shifts by one.
interface FancyStyle { id: string; name: string; upper: number | null; lower: number | null; digit?: number; digitOneBased?: boolean; digitZero?: number; suffix?: string; prefix?: string }
const FANCY_STYLES: FancyStyle[] = [
  // Mathematical Bold
  { id: 'bold', name: 'Bold', upper: 0x1D400, lower: 0x1D41A, digit: 0x1D7CE },
  // Mathematical Italic (no italic 'h' lowercase — substitute U+210E later)
  { id: 'italic', name: 'Italic', upper: 0x1D434, lower: 0x1D44E },
  // Bold Italic
  { id: 'bold_italic', name: 'Bold Italic', upper: 0x1D468, lower: 0x1D482 },
  // Script
  { id: 'script', name: 'Script', upper: 0x1D49C, lower: 0x1D4B6 },
  // Bold Script
  { id: 'bold_script', name: 'Bold Script', upper: 0x1D4D0, lower: 0x1D4EA },
  // Fraktur
  { id: 'fraktur', name: 'Fraktur', upper: 0x1D504, lower: 0x1D51E },
  // Bold Fraktur
  { id: 'bold_fraktur', name: 'Bold Fraktur', upper: 0x1D56C, lower: 0x1D586 },
  // Double-struck (Blackboard)
  { id: 'double_struck', name: 'Double-Struck', upper: 0x1D538, lower: 0x1D552, digit: 0x1D7D8 },
  // Monospace
  { id: 'monospace', name: 'Monospace', upper: 0x1D670, lower: 0x1D68A, digit: 0x1D7F6 },
  // Sans-Serif Bold
  { id: 'sans_bold', name: 'Sans Bold', upper: 0x1D5D4, lower: 0x1D5EE, digit: 0x1D7EC },
  // Fullwidth (decorative)
  { id: 'fullwidth', name: 'Fullwidth', upper: 0xFF21, lower: 0xFF41, digit: 0xFF10 },
  // Decorative: parenthesized letters
  { id: 'parenthesized', name: 'Parenthesized', upper: 0x1F110, lower: 0x249C },
  // Decorative: circled letters
  { id: 'circled', name: 'Circled', upper: 0x24B6, lower: 0x24D0, digit: 0x2460, digitOneBased: true, digitZero: 0x24EA },
  // Negative circled
  { id: 'negative_circled', name: 'Negative Circled', upper: 0x1F150, lower: 0x1F150, digit: 0x2776, digitOneBased: true, digitZero: 0x24FF },
  // Squared letters
  { id: 'squared', name: 'Squared', upper: 0x1F130, lower: 0x1F130 },
  // Sans-Serif (regular)
  { id: 'sans_serif', name: 'Sans-Serif', upper: 0x1D5A0, lower: 0x1D5BA, digit: 0x1D7E2 },
  // Sans-Serif Italic
  { id: 'sans_italic', name: 'Sans Italic', upper: 0x1D608, lower: 0x1D622 },
  // Sans-Serif Bold Italic
  { id: 'sans_bold_italic', name: 'Sans Bold Italic', upper: 0x1D63C, lower: 0x1D656 },
  // Mathematical Italic Bold Script (rare but elegant)
  { id: 'cursive', name: 'Cursive', upper: 0x1D4D0, lower: 0x1D4EA },
  // Bubble (negative circled w/ digits)
  { id: 'bubble', name: 'Bubble', upper: 0x24B6, lower: 0x24D0, digit: 0x2460, digitOneBased: true, digitZero: 0x24EA },
  // Cute-style with combining strikethrough — done as a suffix combiner
  { id: 'strikethrough', name: 'Strikethrough', upper: null, lower: null, suffix: '̶' },
  { id: 'underline', name: 'Underline', upper: null, lower: null, suffix: '̲' },
  // Double underline
  { id: 'double_underline', name: 'Double Underline', upper: null, lower: null, suffix: '̳' },
  // Tilde combining
  { id: 'wavy', name: 'Wavy', upper: null, lower: null, suffix: '̃' },
  // Spaced — adds a hair space after each character
  { id: 'spaced', name: 'Spaced', upper: null, lower: null, suffix: ' ' },
  // Reverse text — char map for backwards letters (Unicode mirror)
  { id: 'flipped', name: 'Flipped (Upside-down)', upper: null, lower: null },
];

// Special mapping for the "flipped" style — upside-down Latin.
const FLIPPED: Record<string, string> = {
  'a': 'ɐ', 'b': 'q', 'c': 'ɔ', 'd': 'p', 'e': 'ǝ', 'f': 'ɟ', 'g': 'ƃ', 'h': 'ɥ',
  'i': 'ᴉ', 'j': 'ɾ', 'k': 'ʞ', 'l': 'l', 'm': 'ɯ', 'n': 'u', 'o': 'o', 'p': 'd',
  'q': 'b', 'r': 'ɹ', 's': 's', 't': 'ʇ', 'u': 'n', 'v': 'ʌ', 'w': 'ʍ', 'x': 'x',
  'y': 'ʎ', 'z': 'z',
  'A': '∀', 'B': 'B', 'C': 'Ɔ', 'D': 'D', 'E': 'Ǝ', 'F': 'Ⅎ', 'G': 'פ', 'H': 'H',
  'I': 'I', 'J': 'ſ', 'K': 'K', 'L': '˥', 'M': 'W', 'N': 'N', 'O': 'O', 'P': 'Ԁ',
  'Q': 'Q', 'R': 'R', 'S': 'S', 'T': '┴', 'U': '∩', 'V': 'Λ', 'W': 'M', 'X': 'X',
  'Y': '⅄', 'Z': 'Z',
  '0': '0', '1': 'Ɩ', '2': 'ᄅ', '3': 'Ɛ', '4': 'ㄣ', '5': 'ϛ', '6': '9', '7': 'ㄥ',
  '8': '8', '9': '6', '.': '˙', ',': '\'', '?': '¿', '!': '¡', "'": ',', '"': ',,',
  '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<',
  '&': '⅋', '_': '‾',
};

function fancyTransform(s: string, style: FancyStyle): string {
  if (style.id === 'flipped') {
    // Reverse + char-map for upside-down effect
    return Array.from(s).reverse().map((c) => FLIPPED[c] ?? c).join('');
  }
  if (style.upper === null && style.lower === null && style.suffix) {
    // Combining-mark style — append suffix after every grapheme.
    return Array.from(s).map((c) => c + style.suffix).join('');
  }
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 65 && cp <= 90 && style.upper !== null) {
      out += String.fromCodePoint(style.upper + (cp - 65));
    } else if (cp >= 97 && cp <= 122 && style.lower !== null) {
      // Math italic has no lowercase 'h' — substitute U+210E (Planck constant)
      if (style.id === 'italic' && ch === 'h') out += 'ℎ';
      else out += String.fromCodePoint(style.lower + (cp - 97));
    } else if (cp >= 48 && cp <= 57 && style.digit) {
      const d = cp - 48;
      if (style.digitOneBased) {
        out += d === 0 ? String.fromCodePoint(style.digitZero ?? style.digit) : String.fromCodePoint(style.digit + (d - 1));
      } else {
        out += String.fromCodePoint(style.digit + d);
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function fancyTextGenerator(inputs: RunInputs): RunOutputs {
  const text = requireString(inputs, 'text');
  const variants = FANCY_STYLES.map((style) => ({
    id: style.id,
    name: style.name,
    text: fancyTransform(text, style),
  }));
  return {
    input: text,
    variants,
    count: variants.length,
  };
}

// ──────────────────────────────────────────────────────────────────────
// instagram_engagement_calculator — (likes + comments) / followers × 100.
// Returns rate + qualitative tier per industry benchmark.
// ──────────────────────────────────────────────────────────────────────
function instagramEngagementCalculator(inputs: RunInputs): RunOutputs {
  const followers = Math.max(0, Number(inputs.followers) || 0);
  const likes = Math.max(0, Number(inputs.likes) || 0);
  const comments = Math.max(0, Number(inputs.comments) || 0);
  const saves = Math.max(0, Number(inputs.saves) || 0);
  const shares = Math.max(0, Number(inputs.shares) || 0);
  if (followers <= 0) throw new Error(`Input 'followers' must be > 0`);

  // Three common ER formulas. The "ERR" (Engagement Rate by Reach) is widely
  // cited but we don't have reach data, so we compute ER by followers + the
  // newer "true engagement" that includes saves and shares.
  const interactions = likes + comments;
  const rate = (interactions / followers) * 100;
  const fullInteractions = likes + comments + saves + shares;
  const fullRate = (fullInteractions / followers) * 100;

  // Phlanx / Influencer Marketing Hub benchmarks for IG (2024-25 averages):
  //   < 1%   low
  //   1-3%   good (industry average)
  //   3-6%   high
  //   > 6%   exceptional
  let tier: string;
  if (rate < 1) tier = 'low';
  else if (rate < 3) tier = 'good';
  else if (rate < 6) tier = 'high';
  else tier = 'exceptional';

  return {
    followers,
    likes,
    comments,
    saves,
    shares,
    interactions,
    engagement_rate_pct: Math.round(rate * 100) / 100,
    full_engagement_rate_pct: Math.round(fullRate * 100) / 100,
    tier,
    benchmark: '0–1% low · 1–3% good · 3–6% high · >6% exceptional',
  };
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

type ToolHandler = (inputs: RunInputs) => RunOutputs;

const HANDLERS: Record<string, ToolHandler> = {
  'social_media.twitter_character_counter': twitterCharacterCounter,
  'social_media.instagram_bio_counter': instagramBioCounter,
  'social_media.tweet_threading_helper': tweetThreadingHelper,
  'social_media.linkedin_unicode_formatter': linkedinUnicodeFormatter,
  'social_media.tweet_generator': tweetGenerator,
  'social_media.whatsapp_chat_generator': whatsappChatGenerator,
  'social_media.youtube_thumbnail_grabber': youtubeThumbnailGrabber,
  'social_media.social_image_resizer': socialImageResizer,
  'social_media.instagram_post_generator': instagramPostGenerator,
  'social_media.instagram_story_generator': instagramStoryGenerator,
  'social_media.og_multi_platform_preview': ogMultiPlatformPreview,
  'social_media.bio_character_counter': bioCharacterCounter,
  'social_media.caption_character_counter': captionCharacterCounter,
  'social_media.fancy_text_generator': fancyTextGenerator,
  'social_media.instagram_engagement_calculator': instagramEngagementCalculator,
};

export const SOCIAL_MEDIA_RUNNER_TOOL_IDS: readonly string[] = Object.freeze(Object.keys(HANDLERS));

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'social-media-runner';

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
      errorMessage: `social-media-runner does not handle tool '${toolId}'`,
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
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const socialMediaRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['social_media']),
  run,
};

export default socialMediaRunner;
