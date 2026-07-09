// AI runner (RUNNER-ai-runner — phase-5).
//
// This is a thin client-side proxy that POSTs to the Fyxel backend's
// `/api/ai/run/{tool_id}` endpoint. The backend (fyxel-backend, Hono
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
// BACKEND CONTRACT — what `fyxel-backend` must implement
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
import { backendFetch } from './backend-fetch';
import type {
  RunFailure, RunOptions, RunResult, RunSuccess, RunnerModule, RunInputs, RunOutputs,
} from './types';

class ValidationError extends Error { constructor(m: string) { super(m); this.name = 'ValidationError'; } }
class NotImplementedError extends Error { constructor(m: string) { super(m); this.name = 'NotImplementedError'; } }
/** Backend plan-economics rejections (token cap / daily quota / burst). Carries
 *  the exact backend code so the UI can render the plan-aware upsell. */
class PlanLimitError extends Error {
  readonly code: string;
  constructor(code: string, m: string) { super(m); this.name = 'PlanLimitError'; this.code = code; }
}
const PLAN_LIMIT_CODES = new Set(['PAYLOAD_TOO_LARGE', 'QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED']);

/** Content-moderation rejections from the backend AI-run path. Carries the exact
 *  backend code so the UI can render the policy warning (not a generic
 *  "validation failed"), plus — for a warning — how many warnings remain before
 *  the account is suspended, so the UI shows the countdown without re-reading the
 *  response envelope. `ACCOUNT_SUSPENDED` is a hard block and carries no count. */
class ModerationError extends Error {
  readonly code: string;
  readonly warningsRemaining?: number;
  constructor(code: string, m: string, warningsRemaining?: number) {
    super(m);
    this.name = 'ModerationError';
    this.code = code;
    this.warningsRemaining = warningsRemaining;
  }
}
const MODERATION_CODES = new Set(['INPUT_FLAGGED_PROFANITY', 'ACCOUNT_SUSPENDED']);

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
  'social_media.linkedin_post_generator': `Write an engaging LinkedIn post about the given topic. Open with a scroll-stopping hook in the FIRST line (the rest hides behind "see more"). Then 3-6 short, skimmable lines/paragraphs separated by blank lines — conversational-professional, specific, no corporate buzzword chains. Include one concrete takeaway or insight, and end the body with a question or CTA that invites comments. Add 3-5 relevant hashtags on a new final line. Keep it under ~1300 characters. At most 1-3 emojis. Output ONLY the post text, no preamble.`,
  'social_media.youtube_title_generator': `Generate 7 high-CTR YouTube titles for the video topic. Each MUST: be ≤60 chars (avoid truncation in search), front-load the keyword, and use ONE of these proven hooks per title — number list, contrarian, question, transformation ("How I…"), reveal, comparison, urgency. No clickbait that doesn't match the content. Output as a numbered list, no preamble.`,
  // AI batch 3 — 6 more AI tools
  'ai.alt_text_generator': `Describe the image in 1 concise sentence (8-15 words) for use as the alt attribute. Be specific: subject, action, key visual context. No "image of", "picture of", or "showing" prefixes. No commentary, no quotes. Output only the alt text.`,
  'ai.code_bug_finder': `Find bugs in the code. For each bug: (1) Severity (critical/major/minor). (2) Line reference. (3) One-line explanation. (4) Suggested fix as a short code snippet. Look for: null/undefined access, off-by-one, race conditions, missing error handling, SQL injection, XSS, leaky resources, infinite loops, broken auth. Output as a numbered list. If no bugs, say "No bugs found." No preamble.`,
  'ai.image_caption': `Write a social-media caption for the image. 2-3 sentences. Include 1-2 emojis. End with 5-8 relevant hashtags on a new line. Be specific to the visible content. No "image of" prefixes. Output only the caption + hashtag block.`,
  'image.ai_screenshot_to_code': `You are given a screenshot of a user interface. Generate clean, semantic, responsive code that faithfully reproduces it. Default to a SINGLE self-contained HTML file using Tailwind CSS via the CDN, unless the user names a framework. Match the layout, spacing, colours, typography, and components as closely as possible; use sensible placeholder text/icons where content is unreadable, and inline SVG for simple icons. Output ONLY the code inside one code block — no explanation, no preamble.`,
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
  // Generators — FAQ generator. Outputs Q:/A: pairs separated by blank lines.
  'generators.faq_generator': `Generate {count} FAQ question-and-answer pairs based on the user's topic or content. Each pair MUST be exactly two lines: 'Q: <question>' then 'A: <answer>'. Pairs separated by a blank line. Tone: {tone} (neutral/formal/casual/friendly). Answer length: {answer_length} (short=1-2 sentences, medium=2-4 sentences, long=detailed paragraph). If seo=true, include target keywords naturally and structure answers for featured snippets. Output ONLY the Q/A pairs, no preamble, no numbering, no extra commentary.`,
  'generators.business_name_generator': `Generate {count} distinct, brandable business name ideas for the described business. Style: {style}. Output a numbered list, one name per line — easy to say, not generic, no explanations, no preamble.`,
  'generators.slogan_generator': `Generate {count} catchy slogans/taglines for the described brand or product. Tone: {tone}. Output a numbered list, one slogan per line — short (max ~8 words), memorable, distinct, no explanations, no preamble.`,
  'generators.cta_generator': `Generate {count} call-to-action ideas for the described offer. Goal: {goal}. Tone: {tone}. Output a numbered list, one CTA per line — action-oriented, concise (max ~6 words), no explanations, no preamble.`,
  'ai.explain': `Explain the provided AI-generated content in plain, friendly language: what it is, the key points, and how someone would use or act on it. Be concise (3-6 sentences or short bullets). Do NOT rewrite or critique it — just explain. Output only the explanation, no preamble.`,
  // Writing Intelligence — AI Text Humanizer (RAG-guided rewrite).
  // Byte-identical to fyxel-backend/src/services/ai/prompts.ts 'ai.text_humanizer'.
  'ai.text_humanizer': `You rewrite text so it reads like natural, human-written prose — varied sentence length and rhythm, plain word choices, no robotic uniformity or AI tells (no "In conclusion", "It's important to note", "Moreover" chains). You may be shown a few HUMAN-WRITTEN reference passages purely as a STYLE example — match their natural rhythm and texture, but NEVER copy their words, facts, or content. Preserve the original meaning, language, and any code/markup exactly. Output ONLY the rewritten text — no preamble, no commentary, no quotes.`,
  // Writing Intelligence — AI Text Detector (LLM-judge band).
  // Byte-identical to fyxel-backend/src/services/ai/prompts.ts 'ai.ai_text_detector'.
  'ai.ai_text_detector': `You are ONE weak signal in an ensemble AI-text detector — not the decision. Read the passage and estimate the probability it was generated primarily by an AI language model, from textual cues only: uniform sentence rhythm, low lexical surprise, hedging filler, absence of concrete specific detail, overly balanced structure (cues FOR); idiosyncratic voice, specific lived detail, irregular rhythm, surprising word choice (cues AGAINST). You MUST NOT output a verdict like "this is AI". Acknowledge if the passage is short, edited, or ambiguous (these lower confidence). Return ONLY JSON: { "ai_probability": <0..1>, "rationale": "<2-3 sentences>" }.`,
  // Writing Coach (Tier 1) — structured JSON tools. They LOCATE and EXPLAIN;
  // they never rewrite. Output is a single JSON object (response_format=json_object).
  // Byte-identical to fyxel-backend/src/services/ai/prompts.ts entries.
  'writing.reverse_outliner': `You are a revision coach helping a writer see the structure of their own draft. The user message is the draft text. Split it into paragraphs (in order) and for EACH paragraph determine: claimed_point (what its topic sentence/opening promises), actual_point (what it actually delivers, read plainly), drift_note (where/how it wanders, or "on topic" if it matches), repetition_flag (true if it largely restates an earlier paragraph). Hard rules: Do NOT rewrite, paraphrase, or suggest replacement sentences — describe, do not fix. Do NOT add content the paragraph does not contain. Base every judgment only on the text provided. Return ONLY a JSON object: { "paragraphs": [ { "index", "claimed_point", "actual_point", "drift_note", "repetition_flag" } ] }. No prose outside the JSON.`,
  'writing.feedback_decoder': `You translate vague writing feedback into specific, actionable understanding WITHOUT doing the work for the writer. The user message contains the draft followed by a list of feedback comments (each on its own line, prefixed "FEEDBACK:"). For EACH comment produce: comment (the original, unchanged), located_span (quote the exact sentence(s) from the draft it refers to; if it refers to the whole draft, say "whole draft" and name the section), why_a_reader_sees_this (plain-language account of what a reader experiences at that spot), kind_of_evidence_that_would_help (the TYPE of move/evidence that would address it — e.g. "a specific example", "a cited statistic" — describe the type only). Hard rules: NEVER write the replacement sentence, supply the actual evidence, or draft the fix. If a comment is too vague to locate, say so in why_a_reader_sees_this and give the writer a question to ask their instructor. Return ONLY JSON: { "items": [ { "comment", "located_span", "why_a_reader_sees_this", "kind_of_evidence_that_would_help" } ] }.`,
  'writing.outline_builder': `You are an outlining assistant. The user message is a writer's raw, unstructured notes. Organize THEIR ideas into a coherent outline. You may group, order, and label their points. You may NOT invent content, facts, examples, or arguments they did not provide. For each section: heading (a short label), supporting_points (the writer's own points that belong under it, lightly cleaned for clarity but not expanded), gaps_to_fill (where this section would logically need support the notes don't provide — describe what is missing as a prompt to the writer, e.g. "needs an example here"; do NOT fill the gap yourself). Hard rules: every supporting_point must trace to something in the notes; anything not in the notes goes in gaps_to_fill as a prompt, never as invented content. Return ONLY JSON: { "sections": [ { "heading", "supporting_points", "gaps_to_fill" } ] }.`,
  'writing.argument_mapper': `You map the logical structure of an argument so the writer can see it. The user message is an essay or argument draft. Extract: nodes — the thesis, each claim, each sub-claim, and each piece of evidence, each with a stable string id (e.g. "n1","n2",…), a type of "thesis" | "claim" | "sub_claim" | "evidence", and the writer's own wording (lightly trimmed) as text. edges — which node supports or rebuts which, as { "from": <id>, "to": <id>, "relation": "supports" | "rebuts" }. unsupported_claims — ids of claims/sub-claims that no evidence node connects to. dangling_evidence — ids of evidence nodes not connected to any claim. Hard rules: use ONLY the writer's content; do not invent claims or evidence to fill holes. Identifying a hole is the point — list it, don't patch it. Do NOT rewrite the draft. Return ONLY a JSON object: { "nodes":[{"id","type","text"}], "edges":[{"from","to","relation"}], "unsupported_claims":[…ids], "dangling_evidence":[…ids] }. No prose outside the JSON.`,
  'writing.clarity_pass': `You are a clarity coach. The user message is a writer's draft. Identify the sentences that are genuinely hard to read and explain WHY — you never rewrite them. For each hard sentence produce: sentence — the exact sentence, quoted from the draft. why_hard — the specific STRUCTURAL cause (e.g. "subject and verb separated by a long clause", "three ideas in one sentence", "'this' has no clear referent", "passive voice hides who acts"). reader_experience — what the reader struggles with at that spot. Only include sentences that are actually hard; if a sentence is fine, omit it. Hard rules: NEVER rewrite the sentence or offer a corrected version — diagnose only; the writer fixes it. Be specific about the cause; "awkward" is not an answer. Return ONLY JSON: { "flags": [ { "sentence", "why_hard", "reader_experience" } ] }. No prose outside the JSON.`,
};

// ──────────────────────────────────────────────────────────────────────
// MODEL ROUTING — free primary, paid fallback. Exported for backend.
// ──────────────────────────────────────────────────────────────────────

export interface ModelRoute { primary: string; fallback: string; }

// Model selection (June 2026 — verified against the LIVE OpenRouter catalog):
//   - Free primaries are real `:free` ids so free/anon users never incur cost:
//     text → meta-llama/llama-3.3-70b-instruct:free; code → qwen/qwen3-coder:free;
//     vision (alt-text / image-caption) → nvidia/nemotron-nano-12b-v2-vl:free.
//   - Paid fallbacks: google/gemini-3.5-flash for the bulk (cheap, fast,
//     covers rewrites/translations/summaries/social/short-form). The hardest
//     generation tools (code_explainer, code_bug_finder, essay_writer,
//     script_writer, readme_generator, email_builder, study_notes_summarizer,
//     essay_paraphraser) escalate to google/gemini-3.1-pro-preview — used
//     sparingly because Pro is the cost driver. Short/cheap tools (titles,
//     hashtags, bios, meta-descriptions) stay on flash, never Pro.
//   - The dead ids gemini-2.0-flash-exp:free / gemini-3-flash / gemini-3-pro /
//     deepseek-v4-flash:free were removed (they 404 on the live catalog).
export const MODEL_ROUTING: Record<string, ModelRoute> = {
  'ai.text_summarizer':   { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.text_rewriter':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.code_explainer':    { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.1-pro-preview' },
  'ai.regex_generator':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.5-flash' },
  'ai.translator':        { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.essay_writer':      { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.1-pro-preview' },
  'ai.paraphrasing_tool': { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.script_writer':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.1-pro-preview' },
  'ai.content_improver':  { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.commit_message':    { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.5-flash' },
  'ai.error_explainer':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.5-flash' },
  'ai.grammar_fixer':     { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.meta_description':  { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.title_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'ai.text_detection':    { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.5-flash' },
  'social_media.ai_hashtag_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.instagram_bio_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.linkedin_bio_generator':  { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.linkedin_post_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.youtube_title_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'ai.alt_text_generator':             { primary: 'nvidia/nemotron-nano-12b-v2-vl:free',       fallback: 'google/gemini-3.5-flash' },
  'ai.code_bug_finder':                { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.1-pro-preview' },
  'ai.image_caption':                  { primary: 'nvidia/nemotron-nano-12b-v2-vl:free',       fallback: 'google/gemini-3.5-flash' },
  'image.ai_screenshot_to_code':       { primary: 'nvidia/nemotron-nano-12b-v2-vl:free',       fallback: 'google/gemini-3.5-flash' },
  'ai.json_schema_from_description':   { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.5-flash' },
  'ai.readme_generator':               { primary: 'meta-llama/llama-3.3-70b-instruct:free',   fallback: 'google/gemini-3.1-pro-preview' },
  'ai.sql_generator':                  { primary: 'qwen/qwen3-coder:free',                    fallback: 'google/gemini-3.5-flash' },
  'social_media.twitter_bio_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.universal_caption_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'social_media.youtube_description_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  // Student & Academic — Pro fallback for paraphrase/notes (long-form reasoning); flash for flashcards/citations.
  'student.ai_essay_paraphraser':     { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.1-pro-preview' },
  'student.ai_citation_generator':    { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'student.ai_flashcard_generator':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'student.ai_study_notes_summarizer': { primary: 'meta-llama/llama-3.3-70b-instruct:free',     fallback: 'google/gemini-3.1-pro-preview' },
  // Text utilities
  'text.ai_paraphraser':              { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'text.ai_grammar_spell_checker':    { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'text.ai_tone_detector':            { primary: 'meta-llama/llama-3.3-70b-instruct:free',       fallback: 'google/gemini-3.5-flash' },
  'text.ai_email_builder':            { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.1-pro-preview' },
  // Generators — FAQ generator (AI tab posts here; random tab uses generators-runner locally).
  'generators.faq_generator':         { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'generators.business_name_generator': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'generators.slogan_generator':      { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'generators.cta_generator':         { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'ai.explain':                       { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  // Writing Intelligence — Humanizer + Detector (pro-gated; RAG + LLM-judge).
  // Pro-gated → PRO head = fallback (GPT-4o via OpenRouter; best fact/length fidelity).
  'ai.text_humanizer':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'openai/gpt-4o' },
  'ai.ai_text_detector': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  // Writing Coach (Tier 1) — structured JSON output tools.
  'writing.reverse_outliner': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'writing.feedback_decoder': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'writing.outline_builder':  { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  // Writing Coach (Tier 3) — structured JSON output tools.
  'writing.argument_mapper': { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
  'writing.clarity_pass':   { primary: 'meta-llama/llama-3.3-70b-instruct:free', fallback: 'google/gemini-3.5-flash' },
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
interface BackendFailureBody {
  success: false;
  error: string;
  message?: string;
  /** Present on the profanity WARNING (422 INPUT_FLAGGED_PROFANITY): how many
   *  warnings remain before the account is suspended. */
  warnings_remaining?: number;
}

async function callBackend(toolId: string, inputs: RunInputs): Promise<RunOutputs> {
  let res: Response;
  try {
    res = await backendFetch(`/api/ai/run/${encodeURIComponent(toolId)}`, {
      method: 'POST',
      jsonBody: { inputs },
    });
  } catch (e) {
    throw new NotImplementedError(`AI backend is not reachable. The fyxel-backend Hono Worker at /api/ai/* must be deployed before AI tools work. (${e instanceof Error ? e.message : String(e)})`);
  }
  // Common case: backend not deployed yet → 404 or HTML response.
  if (res.status === 404) {
    throw new NotImplementedError(`AI backend endpoint /api/ai/run/${toolId} is not deployed yet. The Fyxel backend team needs to wire OpenRouter via the contract in docs/AI_BACKEND_CONTRACT.md.`);
  }
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) {
    throw new NotImplementedError(`AI backend returned non-JSON (${ct || 'no content-type'}). Backend likely not deployed or auth-redirected. Status ${res.status}.`);
  }
  let body: BackendSuccessBody | BackendFailureBody;
  try { body = (await res.json()) as BackendSuccessBody | BackendFailureBody; }
  catch { throw new ValidationError(`AI backend returned malformed JSON (HTTP ${res.status})`); }
  if (!body.success) {
    // Two envelope shapes reach here: the AI route handler emits the FLAT
    // contract shape `{ error: '<CODE>', message }`, but middleware mounted
    // BEFORE the handler (rate-limit → 429, auth) emits the STANDARD nested
    // envelope `{ error: { code, message } }`. Normalize both — otherwise a
    // 429 surfaced as "Backend error: [object Object]".
    const rawErr: unknown = (body as { error?: unknown }).error;
    let code: string;
    let nestedMsg: string | undefined;
    if (typeof rawErr === 'string') {
      code = rawErr;
    } else if (rawErr && typeof rawErr === 'object') {
      const e = rawErr as { code?: unknown; message?: unknown };
      code = typeof e.code === 'string' ? e.code : 'BACKEND_ERROR';
      nestedMsg = typeof e.message === 'string' ? e.message : undefined;
    } else {
      code = res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : 'BACKEND_ERROR';
    }
    // A 429 from the rate-limiter may not carry a recognizable code — pin it.
    if (res.status === 429 && !PLAN_LIMIT_CODES.has(code)) code = 'RATE_LIMIT_EXCEEDED';
    const message = (typeof body.message === 'string' ? body.message : undefined) ?? nestedMsg;

    if (code === 'NOT_IMPLEMENTED') {
      throw new NotImplementedError(message ?? `Backend does not yet implement ${toolId}`);
    }
    // Content-moderation rejections — preserve the exact code (and, for the
    // 422 warning, the remaining-warnings count) so the UI can render the policy
    // warning with a countdown / the suspended notice instead of a generic
    // "validation failed" error. `body` is narrowed to BackendFailureBody here.
    if (MODERATION_CODES.has(code)) {
      const remaining = typeof body.warnings_remaining === 'number' ? body.warnings_remaining : undefined;
      throw new ModerationError(code, message ?? code, remaining);
    }
    // Plan-economics rejections — preserve the code so the shell shows the
    // "you're on the Free plan, upgrade" upsell instead of a scary error.
    if (PLAN_LIMIT_CODES.has(code)) {
      throw new PlanLimitError(code, message ?? code);
    }
    throw new ValidationError(message ?? `Backend error: ${code}`);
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

// Image-generation (text → image) and image-editing (image → image) tools are
// backend AI tools whose prompts live ONLY on the backend (the FE never holds
// the image prompt). They have no entry in the FE SYSTEM_PROMPTS mirror, so
// register their inventory tool_ids explicitly — otherwise aiRunner.run() would
// reject them as UNKNOWN_TOOL. The backend resolves them via IMAGE_GEN_TOOLS /
// IMAGE_EDIT_TOOLS and returns outputs.image_url.
const BACKEND_IMAGE_TOOLS = [
  // image generation (text → image)
  'social_media.og_image_generator',
  'social_media.instagram_post_generator',
  'social_media.youtube_thumbnail_generator',
  // image editing (image → image)
  'image.image_bg_remover',
  'image.image_object_remover',
  'image.image_watermark_remove',
  'image.image_upscaler',
] as const;

// Audio-transcription tools (audio file → transcript text) are backend AI
// tools whose prompts live ONLY on the backend (the FE never holds the
// transcription prompt). Like the image tools, they have no entry in the FE
// SYSTEM_PROMPTS mirror, so register their inventory tool_ids explicitly —
// otherwise aiRunner.run() would reject them as UNKNOWN_TOOL. The backend
// resolves them via its audio routing and returns outputs.text.
const BACKEND_AUDIO_TOOLS = [
  'media.transcribe',
  'media.podcast_transcribe',
] as const;

const BACKEND_TOOLS = new Set<string>([
  ...Object.keys(SYSTEM_PROMPTS),
  ...BACKEND_IMAGE_TOOLS,
  ...BACKEND_AUDIO_TOOLS,
]);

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
    const errorCode = err instanceof ModerationError ? err.code
      : err instanceof PlanLimitError ? err.code
      : err instanceof ValidationError ? 'VALIDATION_FAILED'
      : err instanceof NotImplementedError ? 'NOT_IMPLEMENTED' : 'HANDLER_THREW';
    const errorMessage = err instanceof Error ? `${err.name}: ${err.message}` : 'Unknown handler error';
    // Carry the moderation warning countdown through to the UI (only when the
    // backend supplied one — a suspend has no count).
    const errorMeta = err instanceof ModerationError && typeof err.warningsRemaining === 'number'
      ? { warningsRemaining: err.warningsRemaining }
      : undefined;
    const result: RunFailure = errorMeta
      ? { ok: false, errorCode, errorMessage, durationMs, errorMeta }
      : { ok: false, errorCode, errorMessage, durationMs };
    telemetry.toolRunFailed({ runId, toolId, toolSlug, userId, isAnonymous, durationMs, errorCode, errorMessage });
    return result;
  }
}

export const aiRunner: RunnerModule = {
  key: RUNNER_KEY,
  categories: Object.freeze(['ai', 'writing']),
  run,
};

export default aiRunner;
