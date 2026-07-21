// src/lib/runners/guide-runner.ts
//
// Client for the Guided Rewrite endpoints: POST /api/ai/guide and /api/ai/guide/check.
// Same flat FE envelope as ai-runner's callBackend: { success, outputs: { data } }.
//
// PRODUCT INVARIANT — read before adding anything here: no predicted detector score exists in these
// types and none may be added. Our users are students. A number they trust that a real scan
// contradicts costs them a misconduct hearing, not a refund. The server returns FACTS we can point
// at ("you wrote 'delve'") plus an always-present caveat, and the UI renders exactly that.
//
// Settled 2026-07-16 by controlled experiment: no automated rewrite flips real GPTZero on faithful
// English prose. GPTZero's own FAQ names the one exception — it cannot identify AI text "heavily
// modified after generation". Text a student genuinely rewrites IS human text. That is what this
// flow produces, and why it does not promise a bypass.

import { backendFetch } from './backend-fetch';
import { throwIfModerated } from './moderation';

export type GuideReasonKind =
  | 'ai_tell'
  | 'cliche'
  | 'hedge'
  | 'casual_tell'
  | 'opener'
  | 'vague'
  | 'generic_exposition';

export interface GuideSpanReason {
  kind: GuideReasonKind;
  /** The literal word/phrase that triggered it. '' for structural reasons. */
  evidence: string;
  /** Reason chip text. */
  explain: string;
}

export interface GuideDocNote {
  kind: 'flat_rhythm' | 'genre' | 'polish_penalty';
  evidence: string;
  explain: string;
}

export interface GuidedSpan {
  index: number;
  text: string;
  /** Offsets into the ORIGINAL draft. Use these to render — do NOT string-match, a repeated
   *  sentence would highlight the wrong one. */
  start: number;
  end: number;
  flagged: boolean;
  reasons: GuideSpanReason[];
  question: string | null;
  /** Reason COUNT, never a likelihood. */
  priority: number;
  /** Writing-craft meter (0..1): how SURPRISING (unpredictable) this sentence reads. A craft signal
   *  to coach the student's own edits — NEVER a detector probability. null when the scorer is off. */
  surprise?: number | null;
}

export interface GuideResult {
  spans: GuidedSpan[];
  docNotes: GuideDocNote[];
  style: {
    style: 'procedural' | 'expository' | 'descriptive' | 'narrative' | 'argumentative';
    detectability: 'low' | 'medium' | 'high';
    suggestReframeToProcedural: boolean;
  };
  ownWordsPct: number;
  flaggedWordCount: number;
  /** ALWAYS present. Render it — it is the honesty contract, not decoration. */
  caveat: string;
  /** Document RHYTHM meter (0..1): burstiness = spread of per-sentence surprise. A craft signal, not
   *  a detector score. null when the scorer is off. */
  rhythm?: number | null;
}

export interface GuideCheckResult {
  ok: boolean;
  cosine: number;
  lengthRatio: number;
  numbersOk: boolean;
  missingNumbers: string[];
  urlsOk: boolean;
  missingUrls: string[];
  entityRetention: number;
  missingEntities: string[];
  reason?: 'numbers' | 'urls' | 'length' | 'cosine';
  /** AI-tells the student's own wording reintroduced. A soft note — never a block. */
  remainingTells: string[];
  /** Plain-language failure text; null when ok. */
  message: string | null;
}

export class GuideUnavailableError extends Error {}

async function callGuide<T>(path: string, inputs: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await backendFetch(path, { method: 'POST', jsonBody: { inputs } });
  } catch (e) {
    throw new GuideUnavailableError(
      `Guided Rewrite backend is not reachable (${e instanceof Error ? e.message : String(e)})`,
    );
  }
  // 501 = the processor has GUIDED_REWRITE_ENABLED unset; 404 = Worker route not deployed. Both mean
  // "dormant", and the caller hides the mode rather than showing an error.
  if (res.status === 404 || res.status === 501) {
    throw new GuideUnavailableError('Guided Rewrite is not enabled on this deployment yet.');
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new GuideUnavailableError(`Guided Rewrite returned non-JSON (HTTP ${res.status}).`);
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
      'Guided Rewrite failed';
    if (code === 'NOT_IMPLEMENTED' || code === 'MODEL_UNAVAILABLE') {
      throw new GuideUnavailableError(msg);
    }
    throwIfModerated(body); // 422 INPUT_FLAGGED_PROFANITY / 403 ACCOUNT_SUSPENDED → ModerationError
    throw new Error(msg);
  }
  return body.outputs.data;
}

/** Analyze a draft: which sentences carry the AI signature, why, and what to ask about each. */
export function fetchGuide(text: string): Promise<GuideResult> {
  return callGuide<GuideResult>('/api/ai/guide', { text });
}

/** Verify ONE student rewrite kept the meaning and the literal facts of ONE original sentence. */
export function checkGuideEdit(original: string, rewrite: string): Promise<GuideCheckResult> {
  return callGuide<GuideCheckResult>('/api/ai/guide/check', { original, rewrite });
}

/**
 * Live SURPRISE for ONE in-progress rewrite (make-it-human coach, Phase 2). Called on a debounced
 * keystroke pause so the Surprise meter climbs as the student writes. A craft signal in [0,1], NEVER
 * a detector probability. Silent-degrade: any failure (dormant deployment, network, scorer off)
 * resolves to null so the caller simply keeps the static analysis-time meter — no toast, no throw.
 */
export async function scoreSentence(sentence: string): Promise<number | null> {
  try {
    const data = await callGuide<{ surprise: number | null }>('/api/ai/score', { sentence });
    return typeof data.surprise === 'number' ? data.surprise : null;
  } catch {
    return null;
  }
}

/**
 * Doc-level SURPRISE (x) and RHYTHM (y) for the 2D "human-zone" indicator (make-it-human coach,
 * Phase 3). Mirrors the processor's scoreSurprise math EXACTLY — mean surprise, and rhythm = clamped
 * stddev/0.25 — but over the CURRENT draft: each accepted rewrite's re-scored surprise replaces its
 * original span, so the dot climbs from bottom-left (AI-flat) toward the top-right as the student
 * rewrites. Aggregates over ALL sentences (flagged + not), matching the processor's whole-doc rhythm.
 *
 * A craft signal, NEVER a detector score: the axes are how UNPREDICTABLE and how VARIED the writing
 * reads under a language model, not a probability that any classifier will call it human.
 */
export function humanZone(
  spans: GuidedSpan[],
  acceptedSurprise: Map<number, number>,
): { surprise: number | null; rhythm: number | null } {
  const vals = spans
    .map((s) => acceptedSurprise.get(s.index) ?? s.surprise)
    .filter((v): v is number => typeof v === 'number');
  if (vals.length === 0) return { surprise: null, rhythm: null };
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  if (vals.length < 2) return { surprise: mean, rhythm: null };
  const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
  return { surprise: mean, rhythm: Math.min(1, Math.sqrt(variance) / 0.25) };
}

/**
 * "% in your own words" — word-weighted over FLAGGED spans only.
 *
 * Deliberately NOT a detector prediction. It answers a question we can actually answer: how much of
 * what we flagged has the student genuinely replaced? A span counts only once its rewrite has passed
 * the server's meaning gate, so the meter cannot be moved by deleting content or by drifting off
 * topic — the two ways the number could otherwise be gamed.
 */
export function ownWordsPct(spans: GuidedSpan[], accepted: Map<number, string>): number {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const flagged = spans.filter((s) => s.flagged);
  const total = flagged.reduce((a, s) => a + words(s.text), 0);
  if (total === 0) return 0;
  const done = flagged.filter((s) => accepted.has(s.index)).reduce((a, s) => a + words(s.text), 0);
  return Math.round((done / total) * 100);
}
