// src/lib/runners/clarity-runner.ts
//
// Client for the deterministic clarity pass: POST /api/ai/clarity.
// Same flat FE envelope as ai-runner's callBackend: { success, outputs: { data } }.
//
// This is a $0 deterministic path — no LLM, no detector score. It cleans up
// scaffolds and stock phrasing and returns the writer's text (edited or kept),
// with a plain-language message when it kept the original. It never claims to
// pass any detector.

import { backendFetch } from './backend-fetch';
import { throwIfModerated } from './moderation';

export interface ClarityResult {
  status: 'edited' | 'kept_original' | 'inconclusive';
  text: string;
  /** Plain-language explanation when the original was kept, else null. */
  message: string | null;
  stats: {
    sentencesTotal: number;
    sentencesEdited: number;
    scaffoldsStripped: number;
    substitutionsApplied: number;
    rhythmMerges: number;
    tellsBefore: number;
    tellsAfter: number;
  } | null;
  meaning: { cosine: number; lengthRatio: number } | null;
  cost_usd: number;
  engine: string;
}

export class ClarityUnavailableError extends Error {}

/** Run the deterministic clarity pass over a draft. */
export async function runClarity(text: string): Promise<ClarityResult> {
  let res: Response;
  try {
    res = await backendFetch('/api/ai/clarity', { method: 'POST', jsonBody: { inputs: { text } } });
  } catch (e) {
    throw new ClarityUnavailableError(
      `Clarity backend is not reachable (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  // 501 = processor unconfigured; 404 = Worker route not deployed. Both mean dormant.
  if (res.status === 404 || res.status === 501) {
    throw new ClarityUnavailableError('The clarity pass is not enabled on this deployment yet.');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new ClarityUnavailableError(`Clarity returned non-JSON (HTTP ${res.status}).`);
  }
  const body = (await res.json()) as
    | { success: true; outputs: { data: ClarityResult } }
    | { success: false; error: unknown; message?: string };

  if (!body.success) {
    const raw: unknown = (body as { error?: unknown }).error;
    const code = typeof raw === 'string' ? raw : ((raw as { code?: string })?.code ?? 'ERROR');
    const msg =
      (body as { message?: string }).message ??
      (raw as { message?: string })?.message ??
      'Clarity pass failed';
    if (code === 'NOT_IMPLEMENTED' || code === 'MODEL_UNAVAILABLE') {
      throw new ClarityUnavailableError(msg);
    }
    throwIfModerated(body); // 422 INPUT_FLAGGED_PROFANITY / 403 ACCOUNT_SUSPENDED → ModerationError
    throw new Error(msg);
  }
  return body.outputs.data;
}
