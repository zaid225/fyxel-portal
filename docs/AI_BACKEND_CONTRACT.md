# AI Backend Contract — `/api/ai/run/{tool_id}`

**Owner:** nexvert-backend (Hono Worker on Cloudflare).
**Consumer:** nexvert-portal `src/lib/runners/ai-runner.ts`.
**Status:** FE-shipped 2026-06-01 (Batch 02 closeout). Backend implementation pending.

The FE proxies all `ai.*` tools to a single backend endpoint. The backend
holds the OpenRouter API key, resolves the per-tool system prompt + model
routing, calls OpenRouter, and returns a canonical envelope. The FE never
sees the API key.

## Endpoint

```
POST /api/ai/run/:tool_id
Content-Type: application/json
Authorization: Bearer <Clerk session token>   ; optional — anon allowed for free tools

Body:
{
  "inputs": {
    // tool-specific (see tables below)
    "text": "...",
    "tone": "professional"
  }
}
```

## Response — success

```json
{
  "success": true,
  "outputs": {
    "text": "<generated content>",
    "tokens_in": 412,
    "tokens_out": 287
  }
}
```

Status: 200. The FE reads `outputs.text` for display and `tokens_in` /
`tokens_out` for the usage chip on the output card.

**`model_used` is deliberately NOT returned to the client** (provider / model
abstraction — IP). The resolved model id is kept server-side in the Langfuse
trace + `tool_runs.metadata.ai` only; never surface it in the UI or response.

## Response — failure

```json
{
  "success": false,
  "error": "<CODE>",
  "message": "<human-readable detail>"
}
```

Canonical error codes (rendered via `t('errors.<CODE>')` on the FE):

| Code | When | Status |
|---|---|---|
| `VALIDATION_FAILED` | Missing/empty `inputs.text` (or other required) | 400 |
| `PAYLOAD_TOO_LARGE` | Input exceeds size cap | 413 |
| `RATE_LIMIT_EXCEEDED` | User/plan/IP rate limit | 429 |
| `MODEL_UNAVAILABLE` | Free + paid model both failed | 502 |
| `TOOL_RUN_FAILED` | OpenRouter call errored | 500 |
| `NOT_IMPLEMENTED` | Backend hasn't wired this tool yet | 501 |

If the FE receives a 404, a non-JSON response, or `success: false` with
`error: 'NOT_IMPLEMENTED'`, it surfaces the "AI runtime is not deployed
yet" copy via `shell.error_not_implemented`.

## Tool → prompt → model routing

Source of truth: `nexvert-portal/src/lib/runners/ai-runner.ts` exports
`SYSTEM_PROMPTS` and `MODEL_ROUTING` constants. Backend should import the
same values (or mirror them under `nexvert-backend/src/ai/prompts.ts`) so
prompts stay in lockstep.

| tool_id | Primary (free) | Fallback (paid) | Inputs |
|---|---|---|---|
| `ai.text_summarizer` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.5-flash` | `text`, `length` (1\|3\|5\|10 sentences) |
| `ai.text_rewriter` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.5-flash` | `text`, `tone` |
| `ai.code_explainer` | `qwen/qwen3-coder:free` | `google/gemini-3.1-pro-preview` | `text` (code body) |
| `ai.regex_generator` | `qwen/qwen3-coder:free` | `google/gemini-3.5-flash` | `text` (description), `flavor` |
| `ai.translator` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.5-flash` | `text`, `target_lang` |
| `ai.essay_writer` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.1-pro-preview` | `text` (topic), `word_count` |
| `ai.paraphrasing_tool` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.5-flash` | `text` |
| `ai.script_writer` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.1-pro-preview` | `text` (topic), `format`, `duration` |
| `ai.content_improver` | `meta-llama/llama-3.3-70b-instruct:free` | `google/gemini-3.5-flash` | `text` |

> The full per-tool routing for all ~36 backend tools lives in `MODEL_ROUTING` in `nexvert-portal/src/lib/runners/ai-runner.ts` (byte-mirrored in `nexvert-backend/src/services/ai/openrouter.ts`). The rows above are the canonical text/code/essay set; vision tools (`ai.alt_text_generator`, `ai.image_caption`) use the free VL primary `nvidia/nemotron-nano-12b-v2-vl:free`.

**Model policy (June 2026, verified live OpenRouter catalog).** Free primaries are real `:free` ids so free/anon users never incur cost (text → `meta-llama/llama-3.3-70b-instruct:free`, code → `qwen/qwen3-coder:free`, vision → `nvidia/nemotron-nano-12b-v2-vl:free`). Paid fallbacks use `google/gemini-3.5-flash` for the bulk; only the hardest generation tools (code explainer/bug-finder, essay/script/readme/email writers, study-notes & essay paraphrasers) escalate to `google/gemini-3.1-pro-preview`. Short/cheap tools (titles, hashtags, bios, meta-descriptions) stay on flash. The earlier `gemini-2.0-flash-exp:free` / `gemini-3-flash` / `gemini-3-pro` / `deepseek-v4-flash:free` ids were removed — they 404 on the live catalog.

Two tools run **locally** in the FE (no backend call):

- `ai.token_counter` — uses `gpt-tokenizer` in browser.
- `ai.timezone_convert` — uses `Intl.DateTimeFormat`.

## Implementation sketch (backend)

```ts
import { OpenAI } from 'openai';
import { SYSTEM_PROMPTS, MODEL_ROUTING } from './ai/prompts'; // mirror FE constants

app.post('/api/ai/run/:tool_id', async (c) => {
  const toolId = c.req.param('tool_id');
  const { inputs } = await c.req.json<{ inputs: Record<string, unknown> }>();

  const promptTemplate = SYSTEM_PROMPTS[toolId];
  const route = MODEL_ROUTING[toolId];
  if (!promptTemplate || !route) {
    return c.json({ success: false, error: 'NOT_IMPLEMENTED' }, 501);
  }

  // Interpolate `{placeholders}` from inputs into the system prompt.
  const system = promptTemplate.replace(/\{(\w+)\}/g, (_, k) =>
    String(inputs[k] ?? '')
  );
  const userContent = String(inputs.text ?? '');

  const openrouter = new OpenAI({
    apiKey: c.env.OPENROUTER_API_KEY,
    baseURL: 'https://openrouter.ai/api/v1',
  });

  async function call(model: string) {
    return openrouter.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userContent },
      ],
    });
  }

  let resp;
  let modelUsed = route.primary;
  try {
    resp = await call(route.primary);
  } catch (err) {
    if (isRateOrQuotaError(err)) {
      modelUsed = route.fallback;
      resp = await call(route.fallback);
    } else throw err;
  }

  return c.json({
    success: true,
    outputs: {
      text: resp.choices[0]?.message?.content ?? '',
      model_used: modelUsed,
      tokens_in: resp.usage?.prompt_tokens ?? 0,
      tokens_out: resp.usage?.completion_tokens ?? 0,
    },
  });
});
```

## Observability — Langfuse

Configure once in the **OpenRouter dashboard** → enable Langfuse
Broadcast and paste the Langfuse public/secret keys. OpenRouter streams
every completion to Langfuse with full request/response payloads,
latency, and token usage. **Zero backend code required** — this avoids
the known OpenTelemetry-on-Cloudflare-Workers compat issues.

## Entitlements / rate limits (Phase 6)

AI tools are gated `free` for the catalog surface but the backend should:

- Anon: 5 calls/day per IP, capped at 500 input tokens, 200 output.
- Free user: 20 calls/day, 1000 in / 500 out per call.
- Pro / Pro+: 200 / 1000 calls per day; 4000 / 2000 token caps.

Rate-limit hits → `RATE_LIMIT_EXCEEDED` (429); over-token-cap →
`PAYLOAD_TOO_LARGE` (413). The FE already renders both codes.

## Test plan

| # | Scenario | Expected |
|---|---|---|
| 1 | POST with valid inputs to `ai.text_summarizer` | 200 `{ success: true, outputs.text }` |
| 2 | POST with empty `text` | 400 `VALIDATION_FAILED` |
| 3 | POST to unknown tool | 501 `NOT_IMPLEMENTED` |
| 4 | Free model returns 429 → fallback fires | 200 with `model_used` = paid fallback |
| 5 | Anon hits 6th call in a day | 429 `RATE_LIMIT_EXCEEDED` |
| 6 | Pro user hits 4001 input tokens | 413 `PAYLOAD_TOO_LARGE` |
| 7 | Langfuse trace appears in dashboard within 60s of call | yes |

## References

- FE runner: [`src/lib/runners/ai-runner.ts`](../src/lib/runners/ai-runner.ts)
- Shared shell: [`src/components/tools/AiPromptShell.tsx`](../src/components/tools/AiPromptShell.tsx)
- Pages: [`src/pages/tools/ai/`](../src/pages/tools/ai/)
- Master PRD task IDs: `TOOL-ai.text_summarizer` … `TOOL-ai.timezone_convert`
  (status: `done-pending-live`; flips to `done` once backend ships)
- OpenRouter docs: <https://openrouter.ai/docs>
- Langfuse Broadcast (zero-code): <https://openrouter.ai/docs/integrations/langfuse>
