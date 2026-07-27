// Client session recorder (REC-01) — rrweb replay capture. DORMANT by default:
//   - gated by the build flag VITE_SESSION_RECORDING_ENABLED === '1' (off → rrweb is never even
//     imported, zero bundle/runtime cost),
//   - sampled (VITE_SESSION_RECORDING_SAMPLE, default 0.1 = 10% of sessions),
//   - self-disables if the backend replies 204 (server-side flag off),
//   - PII-masked (all inputs masked; add class `rr-block`/`rr-mask` to hide elements/text).
// Recordings stream to POST /api/session-recording/chunk (stored in R2 off-box). Best-effort.
import { api } from './api';

const ENABLED = import.meta.env.VITE_SESSION_RECORDING_ENABLED === '1';
const SAMPLE = Number(import.meta.env.VITE_SESSION_RECORDING_SAMPLE ?? '0.1');
const FLUSH_MS = 10_000;
const CHUNK_EVENTS = 50;
const ENDPOINT = '/api/session-recording/chunk';

let started = false;

/** Start recording this session if enabled + sampled in. Idempotent; safe to call on every mount. */
export async function startSessionRecording(getToken?: () => Promise<string | null>): Promise<void> {
  if (started || !ENABLED || typeof window === 'undefined' || typeof crypto?.randomUUID !== 'function') return;
  if (Math.random() > SAMPLE) return; // sampled out — never records this session
  started = true;

  const sessionId = crypto.randomUUID();
  const startedAt = Date.now();
  let buffer: unknown[] = [];
  let seq = 0;
  let disabled = false;
  let stopFn: (() => void) | undefined;

  const flush = async (viaBeacon = false) => {
    if (disabled || buffer.length === 0) return;
    const events = buffer;
    buffer = [];
    if (viaBeacon && navigator.sendBeacon) {
      try {
        navigator.sendBeacon(ENDPOINT, new Blob([JSON.stringify({ session_id: sessionId, seq: seq++, events, started_at: startedAt })], { type: 'application/json' }));
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      const token = getToken ? await getToken() : null;
      const res = await api.post<unknown>(ENDPOINT, { session_id: sessionId, seq: seq++, events, started_at: startedAt }, { token: token ?? undefined });
      // Backend returns 204 (→ api returns undefined) when recording is disabled server-side. Stop.
      if (res === undefined) {
        disabled = true;
        stopFn?.();
      }
    } catch {
      /* best-effort — drop the chunk */
    }
  };

  try {
    const { record } = await import('rrweb');
    stopFn = record({
      emit: (event) => {
        if (disabled) return;
        buffer.push(event);
        if (buffer.length >= CHUNK_EVENTS) void flush();
      },
      maskAllInputs: true,
      maskInputOptions: { password: true, email: true, tel: true },
      blockClass: 'rr-block',
      maskTextClass: 'rr-mask',
      recordCanvas: false,
      collectFonts: false,
    });
  } catch {
    started = false; // rrweb failed to load — allow a later retry, don't crash
    return;
  }

  const timer = setInterval(() => void flush(), FLUSH_MS);
  const onHide = () => {
    if (document.visibilityState === 'hidden') void flush(true);
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', () => {
    clearInterval(timer);
    void flush(true);
  });
}
