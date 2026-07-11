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
 *   → if requireLetters: refine(has-a-letter,'no_letters')
 */
export function makeTextSchema(opts?: { max?: number; requireLetters?: boolean }) {
  const base = z
    .string()
    .trim()
    .min(1, 'required')
    .max(opts?.max ?? TEXT_TOOL_MAX, 'text_too_long');
  // Reject input that is only numbers / symbols / whitespace — there is no prose
  // to run the tool on (mirrors humanizerFormSchema's `no_letters` refine).
  return opts?.requireLetters ? base.refine((s) => /\p{L}/u.test(s), 'no_letters') : base;
}

/** Trims and, when the string has no http(s) scheme, prepends `https://`. */
export function normalizeUrl(s: string): string {
  const trimmed = s.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

// Matches any leading URI scheme (`scheme:` per RFC 3986 — letter, then
// letters/digits/+/-/.). Used to detect a scheme BEFORE normalizeUrl runs, so
// we never blindly prepend `https://` to `javascript:...` / `ftp:...` etc.
const URI_SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;

/** True when `s` carries a URI scheme that is NOT http/https (e.g. javascript:, ftp:, mailto:). */
function hasDisallowedScheme(s: string): boolean {
  return URI_SCHEME_RE.test(s) && !/^https?:\/\//i.test(s);
}

/**
 * Single URL field for the proxy tools (header viewer, redirect checker, page
 * size checker, website analyzer, …). Accepts a schemeless URL (normalized to
 * https before validating) but rejects anything that doesn't resolve to a real
 * http(s) URL — including scheme-smuggling attempts like `javascript://alert(1)`,
 * `ftp://…`, `mailto:…`, `file:///…`, `vbscript:…`, `ws://…`.
 *
 * SECURITY: any raw input that already carries a non-http(s) scheme is rejected
 * up front — it is NEVER passed through `normalizeUrl` (which would otherwise
 * prepend `https://` and let `new URL()` parse it as a valid https URL). Only
 * schemeless inputs or explicit http/https reach `normalizeUrl` + `new URL()`,
 * and we re-check the parsed protocol as belt-and-suspenders.
 */
export const toolUrlSchema = z
  .string()
  .trim()
  .min(1, 'required')
  .max(URL_MAX, 'url_too_long')
  .refine((s) => {
    // Reject a smuggled scheme before it can be normalized into an https URL.
    if (hasDisallowedScheme(s)) return false;
    try {
      const u = new URL(normalizeUrl(s));
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'invalid_url');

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

/** Positive, finite monetary/quantity amount field. */
export const amountSchema = z.coerce
  .number({ error: 'invalid_amount' })
  .positive('invalid_amount')
  .finite('invalid_amount');
