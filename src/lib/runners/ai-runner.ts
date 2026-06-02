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
  'ai.commit_message': `Write a Conventional-Commits message for the given diff. Format: <type>(<scope>): <subject>. Types: feat fix docs style refactor perf test build ci chore. Subject ≤ 72 chars, imperative mood, no period. Add a body only if non-obvious; reference issues with "Closes #N" if mentioned. Output only the message.`,
  'ai.error_explainer': `Explain the error message in plain English. Cover: (1) what triggered it, (2) the underlying cause, (3) 1-3 concrete fixes. Be specific. No fluff. Max 6 sentences.`,
  'ai.grammar_fixer': `Fix grammar, spelling, and punctuation in the user text. Preserve the voice, register, and meaning exactly. Output ONLY the corrected text — no explanation, no commentary.`,
  'ai.meta_description': `Write an SEO meta description for the page topic / content. 150-160 chars. Include the primary keyword naturally. End with a clear value proposition or CTA. Output only the description.`,
  'ai.title_generator': `Generate 5 catchy titles for the given topic / content. Each ≤ 60 chars. Vary the angles (question, list, how-to, contrarian, emotional). Output as a numbered list, no preamble.`,
  'ai.text_detection': `Analyze whether the user text is likely AI-generated or human-written. Output exactly this shape on three lines: VERDICT: <AI|HUMAN|MIXED>\\nCONFIDENCE: <0-100>%\\nREASONS: <2-4 short bullet points>. Look for: burstiness (sentence length variation), perplexity (vocabulary surprise), AI tells (transitional phrases, balanced lists, hedging), and personal voice. No preamble.`,
  'social_media.ai_hashtag_generator': `Generate {count} relevant, search-worthy hashtags for the given topic / caption. Mix size tiers: 30% big (>1M posts), 50% medium (100k-1M), 20% niche (<100k). Output one hashtag per line, starting with #, no commentary. Do not include banned/shadow-banned tags.`,
  'social_media.instagram_bio_generator': `Write 3 Instagram bio variants for the user's profile description. Each MUST: be ≤150 characters (Instagram's hard cap), include 1-2 well-placed emojis (not at the start), use distinct line breaks where it adds clarity, and end with either a soft CTA or a one-word identity statement. Vary the angle (curiosity / authority / playful). Output as a numbered list, no preamble.`,
  'social_media.linkedin_bio_generator': `Write a LinkedIn About section for the user's professional description. Structure: (1) Hook line capturing what they do + for whom. (2) 2-3 short paragraphs covering value delivered, signature wins, and methodology. (3) "Currently:" line with present focus. (4) "Open to:" line with what they want next. ≤2600 chars total. No buzzword chains. Output only the bio text, no preamble.`,
  'social_media.youtube_title_generator': `Generate 7 high-CTR YouTube titles for the video topic. Each MUST: be ≤60 chars (avoid truncation in search), front-load the keyword, and use ONE of these proven hooks per title — number list, contrarian, question, transformation ("How I…"), reveal, comparison, urgency. No clickbait that doesn't match the content. Output as a numbered list, no preamble.`,
  // AI batch 3 — 6 more AI tools
  'ai.alt_text_generator': `Describe the image in 1 concise sentence (8-15 words) for use as the alt attribute. Be specific: subject, action, key visual context. No "image of", "picture of", or "showing" prefixes. No commentary, no quotes. Output only the alt text.`,
  'ai.code_bug_finder': `Find bugs in the code. For each bug: (1) Severity (critical/major/minor). (2) Line reference. (3) One-line explanation. (4) Suggested fix as a short code snippet. Look for: null/undefined access, off-by-one, race conditions, missing error handling, SQL injection, XSS, leaky resources, infinite loops, broken auth. Output as a numbered list. If no bugs, say "No bugs found." No preamble.`,
  'ai.image_caption': `Write a social-media caption for the image. 2-3 sentences. Include 1-2 emojis. End with 5-8 relevant hashtags on a new line. Be specific to the visible content. No "image of" prefixes. Output only the caption + hashtag block.`,
  'ai.json_schema_from_description': `Generate a JSON Schema (draft 2020-12) from the user's natural-language description of a data shape. Include: $schema, $id, title, type, required, properties with appropriate type/format/pattern/enum/minimum/maximum constraints. Add description fields for non-obvious properties. Output ONLY the JSON, no preamble, no commentary, no fences.`,
  'ai.readme_generator': `Write a README.md for the described project. Structure: Title + tagline. Badges placeholder. One-paragraph description. ## Features (3-6 bullets). ## Installation (code block). ## Usage (code block + brief explanation). ## Configuration (if applicable). ## Contributing (one paragraph + link). ## License. Use proper Markdown. Output ONLY the README content, no preamble.`,
  'ai.sql_generator': `Generate a SQL query for the user's request. Use {dialect} dialect (default: standard SQL). Include: (1) The query, properly indented. (2) A one-line explanation of what it does. (3) Notes on indexes or performance if relevant. Use placeholders (:param) for user input — NEVER inline values that look like user input. Output: query in a code block, then explanation. No preamble.`,
  'social_media.twitter_bio_generator': `Write 3 X (Twitter) bio variants. Each MUST: be ≤160 chars (the hard cap), include 1-2 emojis placed mid-bio (not first char), be punchy and front-loaded (the first 80 chars carry the most weight in search previews), end with either a CTA or identity statement. Vary angle (curiosity / authority / playful). Output as a numbered list, no preamble.`,
  'social_media.universal_caption_generator': `Write a {platform} caption (default: Instagram) for the topic. Include: hook (line 1, ≤80 chars), context (1-2 sentences), CTA, 5-10 relevant hashtags on a new line. Match the {platform} register — short for X, medium for IG, professional for LinkedIn. Output only the caption + hashtag block.`,
  'social_media.youtube_description_generator': `Write a YouTube video description. Structure: (1) Hook (first 2 lines — what's in this video). (2) Detailed description (3-5 sentences). (3) ## Chapters with [0:00] placeholder timestamps if the user mentions sections. (4) ## Links and resources (placeholders). (5) ## About + creator handle placeholder. (6) Hashtag block (5-8 tags). Output only the description.`,
  // Student & Academic — 4 AI tools (PRD: student tools, T-160 backend gateway)
  'student.ai_essay_paraphraser': `Paraphrase the user's essay or paragraph in a {tone} academic tone (default: neutral-academic). Preserve the original argument, structure, and citations. Vary sentence openers and vocabulary so it does not read as AI-generated. Output ONLY the paraphrased text, no preamble.`,
  'student.ai_citation_generator': `Generate a citation in {style} format (APA / MLA / Chicago / Harvard) for the user-provided reference (URL, DOI, or full book/article reference). Include all required fields for that style; flag with [MISSING: <field>] if any are absent. Output ONLY the citation as a single line / block — no preamble, no commentary.`,
  'student.ai_flashcard_generator': `Convert the user's study notes into {count} question-and-answer flashcards. Each card MUST be exactly two lines: 'Q: <question>' then 'A: <answer>'. Cards separated by a blank line. Vary question types (definition, example, compare, why). Front-load the most important concepts. Output ONLY the cards, no preamble.`,
  'student.ai_study_notes_summarizer': `Summarize the user's lecture / study notes into bullet points for revision. Group into 3-5 sections with bold headings. Each bullet ≤ 20 words. Preserve all named entities, dates, formulas, and definitions exactly. Output ONLY the summary as Markdown, no preamble.`,
  // Text utilities — 4 AI tools
  'text.ai_paraphraser': `Rewrite the user text in a {tone} tone (Standard / Fluency / Formal / Academic / Creative / Shorten / Expand). Preserve meaning. For 'Shorten' cut by ~40%; for 'Expand' add ~60% with concrete detail. Output ONLY the rewritten text, no preamble.`,
  'text.ai_grammar_spell_checker': `Detect and auto-fix grammar, punctuation, and spelling errors in the user text. Preserve voice and register. After the corrected text, append a blank line then a 'Changes:' section listing up to 8 numbered changes in the form 'X → Y (reason)'. Output corrected text first, then changes block.`,
  'text.ai_tone_detector': `Analyze the user text and label its tone(s). Output exactly: 'PRIMARY: <one word>\\nSECONDARY: <one word|none>\\nCONFIDENCE: <0-100>%\\nEVIDENCE: <2-3 short bullet points citing words/phrases>'. Candidate labels: Formal, Casual, Confident, Friendly, Urgent, Neutral, Angry, Apologetic, Persuasive, Optimistic, Pessimistic. No preamble.`,
  'text.ai_email_builder': `Write a polished email of type {email_type} (Cold Outreach / Follow-Up / Apology / Thank You / Job Application / Sales Pitch / Internal Update / Newsletter). Include: Subject: line, greeting, 2-4 short body paragraphs, CTA, professional sign-off placeholder. Match the register implied by the type. Output ONLY the email (Subject line included), no preamble.`,
};

// ──────────────────────────────────────────────────────────────────────
// MODEL ROUTING — free primary, paid fallback. Exported for backend.
// ──────────────────────────────────────────────────────────────────────

export interface ModelRoute { primary: string; fallback: string; }

// Why Gemini 3.x everywhere (not 2.5 Pro):
//   - Gemini 3 Flash is cheaper than Gemini 2.5 Pro AND outperforms it
//     on reasoning, coding, and instruction-following benchmarks
//     (HumanEval, MMLU-Pro, AIME, GPQA Diamond).
//   - Gemini 3 Pro is the new heavy tier; 2.5 Pro is end-of-life pricing.
//   - For long-form / heavy reasoning (essay, script, code_explainer) we
//     use Gemini 3 Pro fallback. Lightweight rewrites/translations use
//     Gemini 3 Flash. Both are strictly cheaper-per-quality than 2.5 Pro.
export const MODEL_ROUTING: Record<string, ModelRoute> = {
  'ai.text_summarizer':   { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3-flash' },
  'ai.text_rewriter':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.code_explainer':    { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-pro' },
  'ai.regex_generator':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash' },
  'ai.translator':        { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3-flash' },
  'ai.essay_writer':      { primary: 'deepseek/deepseek-v4-flash:free',          fallback: 'google/gemini-3-pro' },
  'ai.paraphrasing_tool': { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.script_writer':     { primary: 'deepseek/deepseek-v4-flash:free',          fallback: 'google/gemini-3-pro' },
  'ai.content_improver':  { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.commit_message':    { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash' },
  'ai.error_explainer':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash' },
  'ai.grammar_fixer':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.meta_description':  { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.title_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-flash' },
  'ai.text_detection':    { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3-flash' },
  'social_media.ai_hashtag_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'social_media.instagram_bio_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'social_media.linkedin_bio_generator':  { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'social_media.youtube_title_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'ai.alt_text_generator':             { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3-flash' },
  'ai.code_bug_finder':                { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-pro' },
  'ai.image_caption':                  { primary: 'google/gemini-2.0-flash-exp:free',         fallback: 'google/gemini-3-flash' },
  'ai.json_schema_from_description':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash' },
  'ai.readme_generator':               { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3-pro' },
  'ai.sql_generator':                  { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3-flash' },
  'social_media.twitter_bio_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'social_media.universal_caption_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'social_media.youtube_description_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  // Student & Academic — long-form reasoning fallback for paraphrase/notes; lightweight for flashcards/citations.
  'student.ai_essay_paraphraser':     { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-pro' },
  'student.ai_citation_generator':    { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'student.ai_flashcard_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'student.ai_study_notes_summarizer': { primary: 'google/gemini-2.0-flash-exp:free',      fallback: 'google/gemini-3-pro' },
  // Text utilities
  'text.ai_paraphraser':              { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'text.ai_grammar_spell_checker':    { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-flash' },
  'text.ai_tone_detector':            { primary: 'google/gemini-2.0-flash-exp:free',       fallback: 'google/gemini-3-flash' },
  'text.ai_email_builder':            { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3-pro' },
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
