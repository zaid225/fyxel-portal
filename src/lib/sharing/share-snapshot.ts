// share-snapshot — the runtime seam that turns "share this tool" from a
// blank-snapshot stub into a real shared result (SHARING-01 defect fix).
//
// The problem this solves
// ────────────────────────────────────────────────────────────────────────
// `<ToolShareMount>` is mounted by the per-tool dispatcher as a SIBLING of
// the shipped tool page — it has no access to the tool's input/output state,
// which lives inside the shared runner shells (DataTransformShell,
// ValidatorShell, UnitConverterShell, FfmpegToolShell, …). So when it minted
// a share it sent EMPTY snapshots and the `/s/:code` viewer rendered blank
// Inputs/Result cards.
//
// The seam
// ────────────────────────────────────────────────────────────────────────
// A tiny module-level registry. The shells write the last *successful* run's
// input/output into the registry keyed by the tool's full slug path
// (`/tools/<category>/<slug>`) — the one identifier both the shell
// (`toolFullSlug`) and the dispatcher (`/tools/${category.slug}/${tool.slug}`)
// can compute identically without threading new props through 470 pages.
// `<ToolShareMount>` reads the registry via `getToolRunSnapshot(slug)` and
// includes the captured snapshot in the create-share payload.
//
// Why a module-level registry (not React context / a store)
// ────────────────────────────────────────────────────────────────────────
//   - The shell and the share button are SIBLINGS in the dispatcher tree;
//     a context provider would have to wrap both, which means editing the
//     dispatcher's render shape and risking the ~135 per-tool unit tests
//     that render shells in isolation. A module singleton needs zero
//     provider wiring and stays invisible to those tests.
//   - "Last run" is inherently a single most-recent value per tool, not
//     reactive UI state — nothing re-renders off it. A plain Map is the
//     simplest correct primitive.
//   - It is opt-in: a shell that never calls `recordToolRun` simply has no
//     entry, and `<ToolShareMount>` falls back to today's title-only share.

import { appendToolRun } from '@/lib/tool-history';

/** The lightweight, JSON-serializable snapshot a tool records after a run. */
export interface ToolRunSnapshot {
  /** Optional richer title (defaults to the tool name at the share site). */
  title?: string;
  /** Optional one-line summary shown above the cards on the viewer. */
  summary?: string;
  /** Plain-JSON inputs the user supplied (heavy/binary fields stripped). */
  inputSnapshot?: Record<string, unknown>;
  /** Plain-JSON outputs the run produced (heavy/binary fields stripped). */
  outputSnapshot?: Record<string, unknown>;
}

// ──────────────────────────────────────────────────────────────────────────
// Size + sanitization guard
// ──────────────────────────────────────────────────────────────────────────
//
// The backend caps the COMBINED input+output snapshot JSON and 413s over the
// limit. We keep a conservative client-side budget below that cap so the
// share always creates successfully with whatever fits. Two failure modes we
// defend against:
//   1. A single huge field — typically a `data:` URL holding a processed
//      video/image/audio (megabytes of base64). Useless as JSON anyway, and
//      it alone blows the cap. We replace it with a short descriptor.
//   2. A merely-large textual snapshot (e.g. a 200 KB minified JSON output).
//      We drop the heavier of the two snapshots first, then truncate.

/** Conservative client budget for the combined snapshot JSON (backend caps at
 *  32 KB; we stay under so headroom absorbs the create-share envelope). */
export const SNAPSHOT_BYTE_BUDGET = 28 * 1024;

/** Per-string length above which a value is treated as "heavy" and replaced
 *  with a descriptor rather than embedded. Catches data: URLs and giant blobs
 *  before they ever reach the JSON.stringify size check. */
const HEAVY_STRING_LEN = 4096;

/** A short stand-in for a value too large (or binary) to embed in a share. */
export interface OmittedFieldNote {
  note: 'omitted';
  reason: 'too-large' | 'binary';
  /** Approx UTF-8 byte size of the value we dropped, for the viewer's info. */
  approxBytes: number;
}

function utf8Bytes(s: string): number {
  // TextEncoder is available in every browser + the jsdom test env. Falls
  // back to the string length (a safe overestimate for the budget check)
  // if some exotic runtime lacks it.
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return s.length;
}

function isDataUrl(s: string): boolean {
  return s.startsWith('data:') || s.startsWith('blob:');
}

/** Replace a heavy/binary string with a descriptor; leave other values alone. */
function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    const bytes = utf8Bytes(value);
    if (isDataUrl(value)) {
      const note: OmittedFieldNote = { note: 'omitted', reason: 'binary', approxBytes: bytes };
      return note;
    }
    if (bytes > HEAVY_STRING_LEN) {
      const note: OmittedFieldNote = { note: 'omitted', reason: 'too-large', approxBytes: bytes };
      return note;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = sanitizeValue(v);
    }
    return out;
  }
  // number / boolean / null / undefined — pass through (undefined drops in
  // JSON.stringify, which is fine).
  return value;
}

function sanitizeRecord(
  record: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (!record) return undefined;
  return sanitizeValue(record) as Record<string, unknown>;
}

function byteSizeOf(value: unknown): number {
  if (value === undefined) return 0;
  return utf8Bytes(JSON.stringify(value));
}

/**
 * The payload `<ToolShareMount>` sends. Both snapshots are guaranteed
 * plain-JSON-serializable and the combined size is guaranteed under
 * `SNAPSHOT_BYTE_BUDGET`. `dropped` is informational (tests + telemetry).
 */
export interface SanitizedSharePayload {
  title?: string;
  summary?: string;
  inputSnapshot?: Record<string, unknown>;
  outputSnapshot?: Record<string, unknown>;
  /** Which snapshot(s) we had to drop wholesale to fit the budget. */
  dropped: Array<'input' | 'output'>;
}

/**
 * Sanitize + size-guard a recorded snapshot into a payload safe to POST.
 *
 * Strategy:
 *   1. Strip heavy/binary fields (data: URLs, >4 KB strings) → descriptors.
 *   2. If still over budget, drop the LARGER of the two snapshots whole
 *      (the output is usually the heavy one; we keep inputs so the share is
 *      still meaningful — "here's what I fed in").
 *   3. If a lone snapshot is STILL over budget, drop it too. The share then
 *      degrades to title-only, which still creates successfully.
 */
export function sanitizeSnapshot(snapshot: ToolRunSnapshot): SanitizedSharePayload {
  let input = sanitizeRecord(snapshot.inputSnapshot);
  let output = sanitizeRecord(snapshot.outputSnapshot);
  const dropped: Array<'input' | 'output'> = [];

  const fits = (): boolean => byteSizeOf(input) + byteSizeOf(output) <= SNAPSHOT_BYTE_BUDGET;

  // Drop the larger snapshot first, then the remaining one if needed.
  while (!fits() && (input !== undefined || output !== undefined)) {
    const inBytes = byteSizeOf(input);
    const outBytes = byteSizeOf(output);
    if (outBytes >= inBytes && output !== undefined) {
      output = undefined;
      dropped.push('output');
    } else if (input !== undefined) {
      input = undefined;
      dropped.push('input');
    } else {
      // Only output remained and it alone exceeds the budget.
      output = undefined;
      dropped.push('output');
    }
  }

  return {
    title: snapshot.title,
    summary: snapshot.summary,
    inputSnapshot: input,
    outputSnapshot: output,
    dropped,
  };
}

// ──────────────────────────────────────────────────────────────────────────
// The registry
// ──────────────────────────────────────────────────────────────────────────

const registry = new Map<string, ToolRunSnapshot>();

// Registry mutations are observable so React consumers (e.g. the draft-save
// mount, which should only offer "Save draft" once there is a run to save)
// can subscribe via useSyncExternalStore instead of polling a plain Map.
const registryListeners = new Set<() => void>();

function notifyRegistryChange(): void {
  registryListeners.forEach((l) => {
    try {
      l();
    } catch {
      /* listener threw — ignore */
    }
  });
}

/** Subscribe to registry changes; returns an unsubscribe function. */
export function subscribeToolRunSnapshots(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => {
    registryListeners.delete(listener);
  };
}

/**
 * Record the last successful run for a tool. Called by the runner shells on
 * their success path. `key` is the tool's full slug path
 * (`/tools/<category>/<slug>`). Passing an empty key is a no-op so a shell
 * that wasn't given a slug never pollutes the registry.
 *
 * Side effect: also appends the run to the persistent per-tool history
 * (`lib/tool-history.ts`) so the "Recent runs" panel populates for free —
 * every shell that records a run for sharing gets history with zero extra
 * wiring. History persistence is best-effort and never blocks the share path.
 */
export function recordToolRun(key: string, snapshot: ToolRunSnapshot): void {
  if (!key) return;
  registry.set(key, snapshot);
  try {
    appendToolRun(key, {
      input: snapshot.inputSnapshot,
      output: snapshot.outputSnapshot,
    });
  } catch {
    // Never let history persistence break recording for sharing.
  }
  notifyRegistryChange();
}

/** Read the last recorded run for a tool, or `null` if none. */
export function getToolRunSnapshot(key: string): ToolRunSnapshot | null {
  if (!key) return null;
  return registry.get(key) ?? null;
}

/** Forget a tool's last run (e.g. when its inputs are cleared/reset). */
export function clearToolRunSnapshot(key: string): void {
  registry.delete(key);
  notifyRegistryChange();
}

/** Test-only: wipe the whole registry between cases. */
export function __resetToolRunRegistry(): void {
  registry.clear();
  notifyRegistryChange();
}
