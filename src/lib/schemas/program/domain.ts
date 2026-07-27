// Domain normalization for the 4-tools "valuation" program (Phase 0, Task 5).
//
// Twin file: `fyxel-backend/src/services/valuation/normalize.ts` implements the
// SAME algorithm + error taxonomy. If you change this function, change the
// backend twin in the SAME PR (and vice versa).
//
// Pipeline: trim → lowercase → reject email-shaped input (`@`) → strip
// scheme/path/query/fragment/port via plain string ops (not `new URL()` — a
// malformed scheme/path must not be masked by a generic URL-parse failure) →
// derive the ASCII (punycode) form → RFC checks (≤253 total, each label
// 1-63 chars, ≥2 labels i.e. a TLD is present, TLD alphabetic ≥2 chars).
//
// ONE deliberate difference from the backend twin: this is browser code, so
// there is no `node:url` `domainToASCII`/`domainToUnicode`. Instead:
//   - ASCII form: the WHATWG `URL` constructor already performs IDNA
//     ToASCII host normalization when parsing — `new URL('http://' + host)
//     .hostname` punycode-encodes a non-ASCII host exactly like
//     `domainToASCII` would, natively in both browsers and Node's global
//     `URL` (which also implements the URL Standard).
//   - Unicode form: there is no browser API to punycode-DECODE an ASCII
//     string back to Unicode. We instead capture the host substring BEFORE
//     ASCII conversion and return that as the "unicode" form. This is exact
//     whenever the caller typed genuine Unicode ("münchen.de" → unicode
//     "münchen.de"), which is the only case this program's UI produces. If a
//     caller instead types an already-ACE/punycode string
//     ("xn--mnchen-3ya.de"), the "unicode" field simply echoes that same
//     punycode string rather than decoding it — the program never needs to
//     decode a punycode-typed domain back to Unicode for display.
export type NormalizedDomain = { ascii: string; unicode: string };

export type NormalizeDomainError = 'empty' | 'invalid_syntax' | 'no_tld' | 'too_long' | 'not_a_domain';

export type NormalizeDomainResult = NormalizedDomain | { error: NormalizeDomainError };

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//;
const TLD_RE = /^[a-z]{2,}$/;

export function normalizeDomain(raw: string): NormalizeDomainResult {
  if (typeof raw !== 'string' || raw.trim().length === 0) return { error: 'empty' };

  let s = raw.trim().toLowerCase();

  // Reject email/userinfo-shaped input outright — this normalizer is for
  // bare domains, not addresses or URLs carrying credentials.
  if (s.includes('@')) return { error: 'not_a_domain' };

  // Strip an explicit scheme, then cut at the first path/query/fragment
  // delimiter, then a trailing `:port`.
  s = s.replace(SCHEME_RE, '');
  const cut = s.search(/[/?#]/);
  if (cut !== -1) s = s.slice(0, cut);
  s = s.replace(/:\d+$/, '');

  if (s.length === 0) return { error: 'empty' };

  const unicode = s;

  let ascii: string;
  try {
    ascii = new URL('http://' + s).hostname;
  } catch {
    return { error: 'invalid_syntax' };
  }
  if (ascii.length === 0) return { error: 'invalid_syntax' };

  if (ascii.length > 253) return { error: 'too_long' };

  const labels = ascii.split('.');
  for (const label of labels) {
    if (label.length < 1 || label.length > 63) return { error: 'invalid_syntax' };
  }
  if (labels.length < 2) return { error: 'no_tld' };

  const tld = labels[labels.length - 1] ?? '';
  if (!TLD_RE.test(tld) && !tld.startsWith('xn--')) return { error: 'no_tld' };

  return { ascii, unicode };
}
