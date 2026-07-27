// Client activity logger (LOG-01). Batches "what are users doing" events and flushes them to
// POST /api/activity/events. Best-effort + non-blocking: it never throws into the caller, never blocks
// UI, and silently drops on failure. Flushes on a timer, on batch-full, and on page-hide (sendBeacon).
//
// Usage: `logActivity('tool.run.started', { tool_slug })`. Call `configureActivity({ getToken })` once
// at app init so authed flushes stamp user_id (page-hide sendBeacon flushes anonymously — no headers).
import { api } from './api';

export interface ActivityEvent {
  event: string;
  tool_slug?: string;
  path?: string;
  metadata?: Record<string, unknown>;
}

const MAX_BATCH = 20;
const FLUSH_MS = 5_000;
const ENDPOINT = '/api/activity/events';

let queue: ActivityEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let getToken: (() => Promise<string | null>) | null = null;

/** Wire the Clerk token getter once (from a top-level component) so authed flushes carry user_id. */
export function configureActivity(opts: { getToken: () => Promise<string | null> }) {
  getToken = opts.getToken;
}

/** Enqueue an event. Fire-and-forget. */
export function logActivity(event: string, props?: Omit<ActivityEvent, 'event'>) {
  if (!event) return;
  queue.push({
    event: event.slice(0, 64),
    tool_slug: props?.tool_slug,
    path: props?.path ?? (typeof location !== 'undefined' ? location.pathname : undefined),
    metadata: props?.metadata,
  });
  if (queue.length >= MAX_BATCH) {
    void flush();
  } else if (!timer) {
    timer = setTimeout(() => void flush(), FLUSH_MS);
  }
}

/** Send the queued batch (best-effort). Clears the timer + queue up front so a failure just drops. */
async function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (queue.length === 0) return;
  const events = queue;
  queue = [];
  try {
    const token = getToken ? await getToken() : null;
    await api.post(ENDPOINT, { events }, { token: token ?? undefined });
  } catch {
    /* best-effort telemetry — drop on failure, never surface */
  }
}

/** Synchronous last-resort flush on page-hide via sendBeacon (no auth headers → anonymous). */
function beaconFlush(): void {
  if (queue.length === 0 || typeof navigator === 'undefined' || !navigator.sendBeacon) return;
  const events = queue;
  queue = [];
  try {
    const blob = new Blob([JSON.stringify({ events })], { type: 'application/json' });
    navigator.sendBeacon(ENDPOINT, blob);
  } catch {
    /* ignore */
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') beaconFlush();
  });
  window.addEventListener('pagehide', beaconFlush);
}
