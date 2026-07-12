// Shared zod schema factory + primitives for text-input tool forms (RHF + Zod).
//
// Generalizes the pattern proven in `humanizer.ts`: every validation message is a
// stable i18n KEY SUFFIX (no English text baked into the schema) — consuming
// components render it via `t(\`shell.validation_${key}\`, { max })` so all three
// locales stay covered from one source of truth. Later batches (shell migrations,
// tool page slices) compose these primitives per-tool rather than hand-rolling
// ad hoc zod chains.

import { z } from 'zod';

/** Hard char cap for free-text AI tool inputs — mirrors the backend AI text cap
 *  (see `humanizer.ts`'s `HUMANIZER_TEXT_MAX`, which is the same 20_000 limit). */
export const TEXT_TOOL_MAX = 20_000;
/** Hard char cap for URL inputs (proxy tools: header viewer, redirect checker, …). */
export const URL_MAX = 2_048;

/**
 * Factory for a trimmed, required, capped text field.
 *   trim → min(1,'required') → max(opts.max ?? TEXT_TOOL_MAX,'text_too_long')
 *   → if opts.min > 1: refine(length>=min,'too_short')
 *   → if requireLetters: refine(has-a-letter,'no_letters')
 *
 * `opts.min` is a SECOND, stricter floor above the base "must not be empty"
 * check (e.g. a backend that rejects a 1-char seed with its own min-length
 * rule — seo.keyword_research requires 2). Kept as a distinct `.refine()`
 * rather than folded into `.min()` so the empty-string case still reports
 * `'required'` (matches every other schema's UX) instead of `'too_short'`.
 */
export function makeTextSchema(opts?: { max?: number; min?: number; requireLetters?: boolean }) {
  const base = z
    .string()
    .trim()
    .min(1, 'required')
    .max(opts?.max ?? TEXT_TOOL_MAX, 'text_too_long');
  const withMin =
    opts?.min !== undefined && opts.min > 1
      ? base.refine((s) => s.length >= opts.min!, 'too_short')
      : base;
  // Reject input that is only numbers / symbols / whitespace — there is no prose
  // to run the tool on (mirrors humanizerFormSchema's `no_letters` refine).
  return opts?.requireLetters ? withMin.refine((s) => /\p{L}/u.test(s), 'no_letters') : withMin;
}

// ASCII tab / LF / CR — the WHATWG URL parser strips these from ANYWHERE in a
// URL before parsing, so `java\tscript:...` resolves to a `javascript:` URL.
// We must strip them the same way BEFORE any scheme analysis, or a smuggled
// scheme slips past a naive regex while `new URL()` still honours it.
const URL_CONTROL_CHARS_RE = /[\t\n\r]/g;

/** Canonical pre-parse cleaning: trim, then strip the tab/CR/LF chars WHATWG removes. */
function cleanUrlInput(raw: string): string {
  return raw.trim().replace(URL_CONTROL_CHARS_RE, '');
}

/**
 * Cleans the input (trim + strip WHATWG control chars) and, when it carries no
 * explicit http(s) scheme, forces an `https://` prefix. The OUTPUT is therefore
 * ALWAYS an http(s) URL string — this is the load-bearing security guarantee
 * for `toolUrlSchema` (a returned value can never be `javascript:`/`data:`/…).
 */
export function normalizeUrl(raw: string): string {
  const cleaned = cleanUrlInput(raw);
  return /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
}

function tryUrl(s: string): URL | null {
  try {
    return new URL(s);
  } catch {
    return null;
  }
}

/**
 * True when `cleaned` (already trim+control-stripped) is an acceptable URL
 * SHAPE — explicit http(s), or schemeless / bare `host:port`. Anything with a
 * non-http(s) scheme (authority form `ftp://` `ws://` `javascript://`, or opaque
 * form `mailto:` `data:` `tel:` `javascript:`) is rejected. The one exception to
 * the opaque-scheme rule is a real `host:port` (e.g. `example.com:8080/path`),
 * which the RFC scheme grammar also matches — we allow it only when it's shaped
 * like `<host>:<digits>` followed by a path/query/fragment boundary or end.
 */
function isAcceptableUrl(cleaned: string): boolean {
  if (!cleaned) return false;
  // Explicit http(s): accept iff it actually parses.
  if (/^https?:\/\//i.test(cleaned)) return tryUrl(cleaned) !== null;
  // Explicit non-http(s) scheme WITH an authority (`scheme://…`): reject.
  if (/^[a-z][a-z0-9+.\-]*:\/\//i.test(cleaned)) return false;
  // Opaque scheme (`scheme:` no `//`) — reject UNLESS it's really `host:port`.
  if (/^[a-z][a-z0-9+.\-]*:/i.test(cleaned) && !/^[^\s:/?#@]+:\d+(?:[/?#]|$)/.test(cleaned)) {
    return false;
  }
  // Schemeless / host:port → force https and confirm it parses.
  return tryUrl(normalizeUrl(cleaned)) !== null;
}

/**
 * Single URL field for the proxy tools (header viewer, redirect checker, page
 * size checker, website analyzer, …). Accepts a schemeless URL or a bare
 * `host:port`, but rejects every non-http(s) scheme — including tab/CR/LF
 * smuggling (`java\tscript:…`) that `new URL()` would otherwise honour.
 *
 * SECURITY: validation runs on the WHATWG-cleaned value, and the schema's
 * `.transform()` makes the OUTPUT the forced-`https://` normalized string. So
 * even if a pathological input slipped past the refine, the value this schema
 * RETURNS can never be a `javascript:`/`data:`/`file:` URL — a consumer using
 * it as an `href` is safe by construction.
 */
export const toolUrlSchema = z
  .string()
  .trim()
  .min(1, 'required')
  .max(URL_MAX, 'url_too_long')
  .refine((v) => isAcceptableUrl(cleanUrlInput(v)), 'invalid_url')
  .transform((v) => normalizeUrl(v));

// Conservative hostname/IPv4/IPv6 matcher for the networking tools (port
// checker, …). Deliberately permissive on IPv6 (accepts a bare or
// bracketed literal) — we're validating "looks like a host", not doing full
// RFC 1123 / RFC 4291 conformance checking.
const HOSTNAME_RE =
  /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const IPV6_RE = /^\[?[0-9a-fA-F:]+\]?$/;

function isValidHost(s: string): boolean {
  if (IPV4_RE.test(s)) return true;
  if (s.includes(':') && IPV6_RE.test(s)) return true;
  return HOSTNAME_RE.test(s);
}

/** Hostname or IP field (networking.port_checker and similar). */
export const hostSchema = z
  .string()
  .trim()
  .min(1, 'required')
  .max(253, 'invalid_host')
  .refine((s) => isValidHost(s), 'invalid_host');

/** TCP/UDP port field. Coerces a string input (native `<input type="number">`
 *  values arrive as strings) then validates the 1..65535 range. */
export const portSchema = z.coerce
  .number({ error: 'invalid_port' })
  .int('invalid_port')
  .min(1, 'invalid_port')
  .max(65535, 'invalid_port');

// Social-handle shape: letters, digits, dot, dash, underscore, 1..30 chars —
// covers the common social platforms without hardcoding any one platform's
// stricter rules.
const HANDLE_RE = /^[A-Za-z0-9._-]{1,30}$/;

/** Handle field. Strips an optional leading '@' before validating. Empty (or
 *  '@'-only) input yields 'required' for consistency with the other schemas;
 *  a present-but-malformed handle yields 'invalid_handle'. */
export const handleSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^@/, ''))
  // Order matters: the empty-check runs first, so its issue is issues[0] for
  // blank input; a non-empty malformed handle only trips the regex refine.
  .refine((s) => s.length > 0, 'required')
  .refine((s) => s.length === 0 || HANDLE_RE.test(s), 'invalid_handle');

/** Positive, finite monetary/quantity amount field. Upper bound mirrors the
 *  backend's india.ts `inrInputSchema` cap (1e12) so a value the FE would
 *  let through never round-trips into a guaranteed VALIDATION_FAILED. */
export const amountSchema = z.coerce
  .number({ error: 'invalid_amount' })
  .positive('invalid_amount')
  .finite('invalid_amount')
  .max(1_000_000_000_000, 'invalid_amount');
