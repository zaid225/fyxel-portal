// AI runner (RUNNER-ai-runner — phase-5).
//
// This is a thin client-side proxy that POSTs to the Nexvert backend's
// `/api/ai/run/{tool_id}` endpoint. The backend (nexvert-backend, Hono
// Worker on Cloudflare) holds the OpenRouter API key, performs the LLM
// call with the per-tool optimized system prompt, and returns a
// canonical `{ ok, outputs, usage, model_used }` envelope.
//
// Two tools handled LOCALLY (no LLM cost):
//   - ai.token_counter      — gpt-tokenizer, runs in-browser
//   - ai.timezone_convert   — Intl API, no AI needed (duplicate of
//                              time_date.timezone_converter)
//
// All other tools (text_summarizer, text_rewriter, code_explainer,
// regex_generator, translator, essay_writer, paraphrasing_tool,
// script_writer, content_improver) POST to the backend.
//
// ─────────────────────────────────────────────────────────────────────
// BACKEND CONTRACT — what `nexvert-backend` must implement
// ─────────────────────────────────────────────────────────────────────
// POST /api/ai/run/:tool_id
//   Body: { inputs: Record<string, unknown> }
//   Auth: optional Clerk session (anonymous allowed for free tools)
//   Response (success):
//     200 { success: true, outputs: { text, model_used, tokens_in, tokens_out } }
//   Response (failure):
//     4xx { success: false, error: '<CODE>', message: '<human>' }
//
// Backend must:
//   1. Resolve `tool_id` → SYSTEM_PROMPTS[tool_id] + MODEL_ROUTING[tool_id].
//   2. Call OpenRouter via OpenAI SDK pointed at https://openrouter.ai/api/v1.
//   3. Try free primary, fall back to paid on 429 / quota.
//   4. Stream-or-buffer at backend's discretion; this client polls JSON.
//   5. Langfuse traces flow automatically via OpenRouter's Broadcast feature
//      (configure once in OpenRouter dashboard → no backend code needed).
//
// SYSTEM_PROMPTS below are exported so the backend can import the same
// constants (planning/i18n/ai-prompts.json mirror) to keep prompts in
// lockstep across FE docs and backend handlers.

import { telemetry } from '@/lib/telemetry';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }

function asString(v: unknown, dflt: string): string { return typeof v === 'string' ? v : dflt; }
function requireString(inputs: RunInputs, key: string): string {
  const v = inputs[key];
  if (typeof v !== 'string' || v.length === 0) throw new ValidationError(`Input '${key}' must be a non-empty string`);
  return v;
}
function asNumber(v: unknown, dflt: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return dflt;
}

// ──────────────────────────────────────────────────────────────────────
// SYSTEM PROMPTS — token-efficient, 1-2 sentences each.
// Prompts are intentionally terse to minimise input tokens. The backend
// can append the user content directly.
// ──────────────────────────────────────────────────────────────────────

export const SYSTEM_PROMPTS: Record<string, string> = {
  'ai.text_summarizer': `Summarize the user text in {length} sentences. Preserve key facts, names, dates, numbers. No preamble.`,
  'ai.text_rewriter': `Rewrite the user text in a {tone} tone. Keep the meaning, change the phrasing. Same length unless requested. Output only the rewrite.`,
  'ai.code_explainer': `Explain what the code does in plain English. Note: (1) inputs and outputs, (2) algorithm, (3) edge cases. No code in your answer. Max 6 sentences.`,
  'ai.regex_generator': `Generate a {flavor} regex matching the described pattern. Output ONLY the regex literal (e.g. /pattern/flags), then a one-line explanation. Test edge cases mentally before answering.`,
  'ai.translator': `Translate the user text to {target_lang}. Preserve formatting, punctuation, code blocks, and proper nouns. No transliteration unless the script is the same.`,
  'ai.essay_writer': `Write an essay on the given topic. Structure: hook → 2-4 body paragraphs → conclusion. Target ~{word_count} words. Original prose only — no boilerplate ("In conclusion", "It is important to note") and no AI tells.`,
  'ai.paraphrasing_tool': `Paraphrase the user text. Different words, same meaning. Match the original register. Output only the paraphrase.`,
  'ai.script_writer': `Write a {format} script: {duration}. Include scene/shot directions where relevant, dialogue, and a hook in the first 5 seconds. Original — no template phrases.`,
  'ai.content_improver': `Improve the user text for clarity, concision, and flow. Fix grammar without changing voice. Output only the improved version.`,
};

// ──────────────────────────────────────────────────────────────────────
// MODEL ROUTING — free primary, paid fallback. Exported for backend.
// ──────────────────────────────────────────────────────────────────────

export interface ModelRoute { primary: string; fallback: string; }

export const MODEL_ROUTING: Record<string, ModelRoute> = {
  'ai.text_summarizer':   { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3.5-flash' },
  'ai.text_rewriter':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.code_explainer':    { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-2.5-pro' },
  'ai.regex_generator':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash-preview' },
  'ai.translator':        { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3.5-flash' },
  'ai.essay_writer':      { primary: 'deepseek/deepseek-v4-flash:free',          fallback: 'google/gemini-2.5-pro' },
  'ai.paraphrasing_tool': { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.script_writer':     { primary: 'deepseek/deepseek-v4-flash:free',          fallback: 'google/gemini-2.5-pro' },
  'ai.content_improver':  { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
};

// ──────────────────────────────────────────────────────────────────────
// LOCAL HANDLERS — no LLM call.
// ──────────────────────────────────────────────────────────────────────

// ai.token_counter — count tokens for OpenAI / Anthropic / Google models
// locally via gpt-tokenizer. Lazy-loaded so the ~200KB encoder doesn't
// hit the initial bundle.
async function tokenCounter(inputs: RunInputs): Promise<RunOutputs> {
  const text = requireString(inputs, 'text');
  const model = asString(inputs.model, 'gpt-4').toLowerCase();
  // gpt-tokenizer ships per-encoding submodules; we use cl100k_base for
  // GPT-4 / GPT-3.5 / most modern chat models. Other encoders can be
  // added when the backend exposes which to use per OpenRouter model.
  const { encode } = await import('gpt-tokenizer');
  const tokens = encode(text);
  const chars = text.length;
  const words = text.split(/\s+/).filter(Boolean).length;
  return {
    tokens: tokens.length,
    characters: chars,
    words,
    chars_per_token: tokens.length > 0 ? Math.round((chars / tokens.length) * 100) / 100 : 0,
    model_encoding: 'cl100k_base',
    model_assumed: model,
  };
}

// ai.timezone_convert — alias around time_date logic (no AI needed).
function timezoneConvert(inputs: RunInputs): RunOutputs {
  const time = requireString(inputs, 'time');
  const fromTz = asString(inputs.from, 'UTC');
  const toTz = asString(inputs.to, 'UTC');
  // Parse the source time (ISO or local-ish) in the source timezone.
  // Strategy: Treat input as if it's already in fromTz, then format in toTz.
  let parsed: Date;
  try {
    parsed = new Date(time);
    if (isNaN(parsed.getTime())) throw new Error('Invalid date');
  } catch {
    throw new ValidationError(`Invalid time '${time}' — provide ISO 8601 (e.g., 2026-06-01T14:30) or RFC 2822`);
  }
  // Validate timezones by attempting Intl format.
  let formatted: string;
  let offset: string;
  try {
    formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: toTz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
      timeZoneName: 'short',
    }).format(parsed);
    offset = new Intl.DateTimeFormat('en-US', { timeZone: toTz, timeZoneName: 'longOffset' })
      .formatToParts(parsed).find((p) => p.type === 'timeZoneName')?.value ?? '';
  } catch {
    throw new ValidationError(`Invalid timezone — use IANA names like 'America/New_York' or 'Asia/Tokyo'`);
  }
  return {
    input_time: time,
    from_tz: fromTz,
    to_tz: toTz,
    converted: formatted,
    offset,
    iso: parsed.toISOString(),
  };
}

// ──────────────────────────────────────────────────────────────────────
// BACKEND PROXY HANDLER — POSTs to /api/ai/run/{tool_id}.
// ──────────────────────────────────────────────────────────────────────

interface BackendSuccessBody { success: true; outputs: Record<string, unknown>; }
interface BackendFailureBody { success: false; error: string; message?: string; }

async function callBackend(toolId: string, inputs: RunInputs): Promise<RunOutputs> {
  let res: Response;
  try {
    res = await fetch(`/api/ai/run/${encodeURIComponent(toolId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputs }),
    });
  } catch (e) {
    throw new NotImplementedError(`AI backend is not reachable. The nexvert-backend Hono Worker at /api/ai/* must be deployed before AI tools work. (${e instanceof Error ? e.message : String(e)})`);
  }
  // Common case: backend not deployed yet → 404 or HTML response.
  if (res.status === 404) {
    throw new NotImplementedError(`AI backend endpoint /api/ai/run/${toolId} is not deployed yet. The Nexvert backend team needs to wire OpenRouter via the contract in docs/AI_BACKEND_CONTRACT.md.`);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new NotImplementedError(`AI backend returned non-JSON (${ct || 'no content-type'}). Backend likely not deployed or auth-redirected. Status ${res.status}.`);
  }
  let body: BackendSuccessBody | BackendFailureBody;
  try { body = (await res.json()) as BackendSuccessBody | BackendFailureBody; }
  catch { throw new ValidationError(`AI backend returned malformed JSON (HTTP ${res.status})`); }
  if (!body.success) {
    const code = body.error ?? 'BACKEND_ERROR';
    if (code === 'NOT_IMPLEMENTED') {
      throw new NotImplementedError(body.message ?? `Backend does not yet implement ${toolId}`);
    }
    throw new ValidationError(body.message ?? `Backend error: ${code}`);
  }
  return body.outputs;
}

// ──────────────────────────────────────────────────────────────────────
// Dispatch.
// ──────────────────────────────────────────────────────────────────────

const LOCAL_HANDLERS: Record<string, (inputs: RunInputs) => RunOutputs | Promise<RunOutputs>> = {
  'ai.token_counter': tokenCounter,
  'ai.timezone_convert': timezoneConvert,
};

const BACKEND_TOOLS = new Set(Object.keys(SYSTEM_PROMPTS));

export const AI_RUNNER_TOOL_IDS: readonly string[] = Object.freeze([
  ...Object.keys(LOCAL_HANDLERS),
  ...BACKEND_TOOLS,
]);

function utf8ByteLength(value: unknown): number {
  try { return new TextEncoder().encode(typeof value === 'string' ? value : JSON.stringify(value ?? null)).length; }
  catch { return 0; }
}
function makeRunId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const RUNNER_KEY = 'ai-runner';

export async function run(opts: RunOptions): Promise<RunResult> {
  const start = performance.now();
  const runId = opts.runId ?? makeRunId();
  const toolId = opts.toolId;
  const toolSlug = opts.toolSlug ?? '';
  const userId = opts.userId ?? null;
  const isAnonymous = opts.isAnonymous ?? userId === null;
  const inputByteSize = utf8ByteLength(opts.inputs);
  telemetry.toolRunStarted({ runId, toolId, toolSlug, userId, isAnonymous, inputByteSize, runnerKey: RUNNER_KEY });

  try {
    let outputs: RunOutputs;
    if (LOCAL_HANDLERS[toolId]) {
      outputs = await LOCAL_HANDLERS[toolId]!(opts.inputs);
    } else if (BACKEND_TOOLS.has(toolId)) {
      outputs = await callBackend(toolId, opts.inputs);
    } else {
      const result: RunFailure = {
        ok: false, errorCode: 'UNKNOWN_TOOL',
        errorMessage: `ai-runner does not handle tool '${toolId}'`,
        durationMs: performance.now() - start,
      };
      telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs: result.durationMs, errorCode: result.errorCode, errorMessage: result.errorMessage });
      return result;
    }
    const durationMs = performance.now() - start;
    const outputByteSize = utf8ByteLength(outputs);
    const result: RunSuccess = { ok: true, outputs, durationMs, outputByteSize };
    telemetry.toolRunCompleted({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, outputByteSize, outputStorageStrategy: 'inline' });
    return result;
  } catch (err) {
    const durationMs = performance.now() - start;
    const errorCode = err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    const result: RunFailure = { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const aiRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['ai']),
  run,
};

export default aiRunner;
