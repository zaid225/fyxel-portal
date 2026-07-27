// Pure input parsing for the Domain Valuation hub's search box.
//
// The textarea accepts domains separated by commas, newlines, or plain
// whitespace ("example.com, foo.org\nbar.net baz.io"). This module owns
// splitting that free-form string into an ordered, deduped token list and
// capping it at the backend's per-request limit (`POST /api/domains/value`
// accepts 1..10 — routes/domains/index.ts's `valueSchema`).
//
// Deliberately NOT domain-validated here: the backend re-validates every
// token via `normalizeDomain` (fyxel-backend/src/services/valuation/normalize.ts,
// mirrored client-side at `@/lib/schemas/program/domain`) and returns
// `{ input, error }` rows for anything malformed — the hub page renders
// those under the results table. Pre-filtering here would just duplicate
// that logic and risk drifting from it; this module only handles the
// split/dedupe/cap mechanics that have no server equivalent to defer to.

/** Matches the backend's `valueSchema` (`domains: z.array(...).min(1).max(10)`). */
export const MAX_DOMAINS_PER_LOOKUP = 10;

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
 * same batch), and caps at `MAX_DOMAINS_PER_LOOKUP`.
 */
export function parseDomainsInput(raw: string): ParsedDomainsInput {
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

  const totalCount = deduped.length;
  return {
    items: deduped.slice(0, MAX_DOMAINS_PER_LOOKUP),
    totalCount,
    wasCapped: totalCount > MAX_DOMAINS_PER_LOOKUP,
  };
}
