// Pure input parsing for the Domain Valuation hub's search boxes (Lookup +
// Bulk tabs).
//
// The textarea accepts domains separated by commas, newlines, or plain
// whitespace ("example.com, foo.org\nbar.net baz.io"). This module owns
// splitting that free-form string into an ordered, deduped token list.
//
// Deliberately NOT domain-validated here: the backend re-validates every
// token via `normalizeDomain` (fyxel-backend/src/services/valuation/normalize.ts,
// mirrored client-side at `@/lib/schemas/program/domain`) and returns
// `{ input, error }` rows for anything malformed — the hub page renders
// those under the results table / invalid list. Pre-filtering here would
// just duplicate that logic and risk drifting from it; this module only
// handles the split/dedupe mechanics that have no server equivalent to
// defer to.

/** Matches the backend's `valueSchema` (`domains: z.array(...).min(1).max(10)`) — the Lookup tab's per-request limit. */
export const MAX_DOMAINS_PER_LOOKUP = 10;

/** Splits on commas and any whitespace, trims, drops empties, dedupes case-insensitively (first occurrence wins). Shared by the capped (Lookup) and uncapped (Bulk) parsers below. */
function splitAndDedupe(raw: string): string[] {
  const tokens = raw
    .split(/[,\s]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);

  const seen = new Set<string>();
  const deduped: string[] = [];
  for (const token of tokens) {
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(token);
  }
  return deduped;
}

export interface ParsedDomainsInput {
  /** Deduped, order-preserving tokens capped at MAX_DOMAINS_PER_LOOKUP — ready to submit as `POST /value`'s `domains` array. */
  items: string[];
  /** Count of distinct non-empty tokens found BEFORE the cap (drives the "N of 10" chip). */
  totalCount: number;
  /** True when totalCount exceeds the cap — the UI shows a "kept the first 10" notice. */
  wasCapped: boolean;
}

/**
 * Splits `raw` on commas and any whitespace (spaces, tabs, newlines),
 * trims each token, drops empties, dedupes case-insensitively (first
 * occurrence wins — matches the backend's ASCII-dedupe posture for the
 * same batch), and caps at `MAX_DOMAINS_PER_LOOKUP`. Used by the Lookup tab.
 */
export function parseDomainsInput(raw: string): ParsedDomainsInput {
  const deduped = splitAndDedupe(raw);
  const totalCount = deduped.length;
  return {
    items: deduped.slice(0, MAX_DOMAINS_PER_LOOKUP),
    totalCount,
    wasCapped: totalCount > MAX_DOMAINS_PER_LOOKUP,
  };
}

export interface ParsedBulkDomainsInput {
  /** Deduped, order-preserving tokens — NO cap (`POST /api/domains/bulk` accepts up to 5000). */
  items: string[];
  totalCount: number;
}

/**
 * Same split/trim/dedupe as `parseDomainsInput` but uncapped — the Bulk
 * tab's `POST /api/domains/bulk` accepts up to 5000 domains (routes/domains/
 * index.ts's `bulkSchema`), far beyond the Lookup tab's 10-domain limit.
 */
export function parseBulkDomainsInput(raw: string): ParsedBulkDomainsInput {
  const items = splitAndDedupe(raw);
  return { items, totalCount: items.length };
}
