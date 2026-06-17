// tool-history — persistent, per-tool "recent runs" history (Issue 1).
//
// Why client-side (localStorage), not server-side `tool_runs`
// ────────────────────────────────────────────────────────────────────────
// The backend `tool_runs` table exists but is NEVER written (writes were
// deferred — `nexvert-backend/src/routes/runs.ts` is read-only, and there is
// no INSERT anywhere). So the server has no run history to show. Building the
// server write path is a large, deferred effort with real privacy weight
// (every tool input/output persisted server-side + R2 for big payloads +
// expiry). For a converter site, "recent runs on this device" is the right
// scope: it works for EVERY runner (client-side tools never touch the backend
// at all), keeps user data on-device, and ships now.
//
// How it populates with zero per-tool wiring
// ────────────────────────────────────────────────────────────────────────
// The runner shells already call `recordToolRun(slug, snapshot)` after a
// successful run (for the share feature). `recordToolRun` now ALSO calls
// `appendToolRun` here — so every tool that records a run for sharing gets
// history for free.
//
// Reactivity: a module-level store + listener set, consumed by
// `useToolHistory` via `useSyncExternalStore`. `getHistory(slug)` returns a
// STABLE array reference between mutations (required by useSyncExternalStore)
// — we only swap a slug's array when it actually changes.

const STORAGE_KEY = 'nexvert.tool-history.v1';

/** Most-recent runs kept per tool. Older entries are dropped. */
const MAX_ENTRIES_PER_TOOL = 15;
/** Per-string length above which a value is replaced with a short descriptor
 *  (catches `data:`/`blob:` URLs and giant blobs before they bloat storage). */
const HEAVY_STRING_LEN = 4096;

export interface ToolHistoryEntry {
  /** Stable id for list keys + per-entry removal. */
  id: string;
  /** Epoch ms when the run was recorded. */
  ts: number;
  /** Sanitized inputs the user supplied. */
  input: Record<string, unknown>;
  /** Sanitized outputs the run produced. */
  output: Record<string, unknown>;
}

/** A short stand-in for a value too large / binary to keep in history. */
interface OmittedNote {
  note: 'omitted';
  reason: 'too-large' | 'binary';
  approxBytes: number;
}

function utf8Bytes(s: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
  return s.length;
}

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') {
    const bytes = utf8Bytes(value);
    if (value.startsWith('data:') || value.startsWith('blob:')) {
      return { note: 'omitted', reason: 'binary', approxBytes: bytes } satisfies OmittedNote;
    }
    if (bytes > HEAVY_STRING_LEN) {
      return { note: 'omitted', reason: 'too-large', approxBytes: bytes } satisfies OmittedNote;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(sanitizeValue);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = sanitizeValue(v);
    return out;
  }
  return value;
}

function sanitizeRecord(record: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!record) return {};
  return sanitizeValue(record) as Record<string, unknown>;
}

// ── In-memory source of truth (hydrated once from localStorage) ───────────────

type Store = Record<string, ToolHistoryEntry[]>;

const EMPTY: ToolHistoryEntry[] = Object.freeze([]) as unknown as ToolHistoryEntry[];
let store: Store | null = null;
const listeners = new Set<() => void>();

function safeLocalStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function load(): Store {
  if (store) return store;
  store = {};
  const ls = safeLocalStorage();
  if (!ls) return store;
  try {
    const raw = ls.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [slug, entries] of Object.entries(parsed as Record<string, unknown>)) {
          if (Array.isArray(entries)) {
            store[slug] = entries.filter(isValidEntry).slice(0, MAX_ENTRIES_PER_TOOL);
          }
        }
      }
    }
  } catch {
    // Corrupt payload — start clean rather than throw.
    store = {};
  }
  return store;
}

function isValidEntry(e: unknown): e is ToolHistoryEntry {
  return (
    !!e &&
    typeof e === 'object' &&
    typeof (e as ToolHistoryEntry).id === 'string' &&
    typeof (e as ToolHistoryEntry).ts === 'number'
  );
}

function persist(): void {
  const ls = safeLocalStorage();
  if (!ls || !store) return;
  try {
    ls.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Quota exceeded / private mode — trim aggressively and retry once.
    try {
      const trimmed: Store = {};
      for (const [slug, entries] of Object.entries(store)) {
        trimmed[slug] = entries.slice(0, 5);
      }
      store = trimmed;
      ls.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Give up persisting; in-memory history still works for the session.
    }
  }
}

function notify(): void {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* listener threw — ignore */
    }
  });
}

function makeId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Append a run to a tool's history. `key` is the tool's full slug path
 * (`/tools/<category>/<slug>`) — the same key the share registry uses. Inputs
 * and outputs are sanitized (heavy/binary fields → descriptors) before storage.
 * A no-op for an empty key.
 */
export function appendToolRun(
  key: string,
  run: { input?: Record<string, unknown>; output?: Record<string, unknown>; ts?: number },
): void {
  if (!key) return;
  const s = load();
  const entry: ToolHistoryEntry = {
    id: makeId(),
    ts: run.ts ?? Date.now(),
    input: sanitizeRecord(run.input),
    output: sanitizeRecord(run.output),
  };
  const prev = s[key] ?? [];
  s[key] = [entry, ...prev].slice(0, MAX_ENTRIES_PER_TOOL);
  persist();
  notify();
}

/** Read a tool's history. Returns a STABLE reference between mutations. */
export function getToolHistory(key: string): ToolHistoryEntry[] {
  if (!key) return EMPTY;
  return load()[key] ?? EMPTY;
}

/** Remove a single entry by id. */
export function removeToolHistoryEntry(key: string, id: string): void {
  const s = load();
  const prev = s[key];
  if (!prev) return;
  const next = prev.filter((e) => e.id !== id);
  if (next.length === prev.length) return;
  if (next.length === 0) delete s[key];
  else s[key] = next;
  persist();
  notify();
}

/** Clear all history for a tool. */
export function clearToolHistory(key: string): void {
  const s = load();
  if (!s[key]) return;
  delete s[key];
  persist();
  notify();
}

/** Subscribe to history changes; returns an unsubscribe function. */
export function subscribeToolHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test-only: wipe the in-memory + persisted store. */
export function __resetToolHistory(): void {
  store = {};
  persist();
  notify();
}
