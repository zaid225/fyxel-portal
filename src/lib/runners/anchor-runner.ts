// src/lib/runners/anchor-runner.ts
//
// Client for the anchor-edit endpoint: POST /api/ai/anchor. Same flat FE envelope as the guide/ai
// runners: { success, outputs: { data } }.
//
// PRODUCT INVARIANT (same as guide-runner): no predicted detector score exists in these types and
// none may be added. The server drops `monitors.scoreAIOut` before it can reach the client. A
// refusal is a NORMAL result — `accepted:false` with a reason — not an error.

import { backendFetch } from './backend-fetch';
import { throwIfModerated } from './moderation';

export interface AnchorResult {
  output: string;
  /** false when the seed was rejected (e.g. it scored majority-AI — not a genuine human seed). */
  accepted: boolean;
  /** Stable server-side reason string (English, log-oriented). The UI renders localized copy, not this. */
  reason?: string;
  /** token-LCS similarity of the output to the human seed. NOT a detector score — never shown as a number. */
  anchorSimilarity: number;
}

export class AnchorUnavailableError extends Error {}

async function callAnchor<T>(path: string, inputs: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await backendFetch(path, { method: 'POST', jsonBody: { inputs } });
  } catch (e) {
    throw new AnchorUnavailableError(
      `Anchor edit backend is not reachable (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  // 501 = the processor has ANCHOR_ENABLED unset; 404 = Worker route not deployed. Both mean "dormant",
  // and the caller hides the mode rather than showing an error.
  if (res.status === 404 || res.status === 501) {
    throw new AnchorUnavailableError('Anchor edit is not enabled on this deployment yet.');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new AnchorUnavailableError(`Anchor edit returned non-JSON (HTTP ${res.status}).`);
  }
  const body = (await res.json()) as
    | { success: true; outputs: { data: T } }
    | { success: false; error: unknown; message?: string };

  if (!body.success) {
    const raw: unknown = (body as { error?: unknown }).error;
    const code = typeof raw === 'string' ? raw : ((raw as { code?: string })?.code ?? 'ERROR');
    const msg =
      (body as { message?: string }).message ??
      (raw as { message?: string })?.message ??
      'Anchor edit failed';
    // MODEL_UNAVAILABLE also covers the node ANCHOR_ENABLED-off path (processor 501 → worker 502).
    if (code === 'NOT_IMPLEMENTED' || code === 'MODEL_UNAVAILABLE') {
      throw new AnchorUnavailableError(msg);
    }
    throwIfModerated(body); // 422 INPUT_FLAGGED_PROFANITY / 403 ACCOUNT_SUSPENDED → ModerationError
    throw new Error(msg);
  }
  return body.outputs.data;
}

/** Rewrite `source` in the voice of the human `anchor` seed. A refused seed returns `accepted:false`. */
export function fetchAnchor(source: string, anchor: string): Promise<AnchorResult> {
  return callAnchor<AnchorResult>('/api/ai/anchor', { source, anchor });
}
