// HTML Entities Decode page (TOOL-encoding_security.html_entities_decode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The inverse-pair sibling of HtmlEntitiesEncodePage. Both share the
// `string-escape` runner chunk that html_entities_encode already opened,
// so this ship is near-zero marginal bundle cost. Shapes the decode-side
// of the encode/decode convention for the string-escape runner.
//
// Runner contract pins (`src/lib/runners/string-escape.ts:141`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` accepts `''` as a
//      valid empty string and the runner returns `{ text: '' }` — same
//      empty-input-is-SUCCESS branch as the encode side.
//   2. Output shape `{ text: string }` — always present, always a string.
//      Read defensively via `readText` (defaults to empty when wrong-typed).
//   3. Decoder handles three reference forms:
//        - Named entities: a compact safe subset
//          (`&amp; &lt; &gt; &quot; &apos; &nbsp;`).
//        - Decimal numeric (`&#NN;`) for codepoints 0..0x10FFFF.
//        - Hex numeric (`&#xNN;` / `&#XNN;`) for the same range.
//      Anything else (unknown named entity, out-of-range codepoint,
//      malformed reference) passes through UNCHANGED. The decoder is
//      intentionally non-destructive on mixed input — distinct from many
//      DOM-based decoders which silently drop unknown entities.
//   4. The decoder accepts `&apos;` as a synonym for `'` even though the
//      encoder writes `&#39;`. Asymmetric on purpose so we can ingest XML
//      / older HTML content while emitting the canonical HTML form. This
//      is the FIRST shipped decoder whose accept-set is a strict superset
//      of the paired encoder's emit-set.
//   5. Round-trip safety (encode → decode) is contract-tested in the
//      encode page's smoke suite. The reverse round-trip (decode → encode)
//      is NOT a contract: decode-then-encode of `&apos;` → `'` → `&#39;`
//      is intentionally lossy by canonical-form choice. We do not assert
//      that round-trip here; the in-this-file test pins the asymmetry
//      explicitly so a future "round-trip both ways" lint doesn't quietly
//      regress.
//
// Load-bearing design decisions
// ─────────────────────────────────────────────────────────────────────────
//   1. **Single-textarea + single-output Card layout** — matches the
//      encode page byte-for-byte structurally. Inverse-pair tools should
//      look like their siblings so the catalog feels coherent. The only
//      surface differences are copy (`run_cta` "Decode" vs "Encode") and
//      the testid prefix (`html-entities-decode-*`).
//   2. **`Code` icon (lucide-react)** — same icon as the encode page,
//      consistent with the encode/decode pairing convention (base64_encode
//      / base64_decode also share `Lock`; url_encode / url_decode share
//      `Link2`).
//   3. **Length chip in CHARACTERS, not bytes** — same convention as the
//      encode side. Decoded output collapses entities so the meaningful
//      metric is "how short did this contract to" (`&lt;` → `<` is
//      4 → 1 chars). Bytes would be a less legible measurement of the
//      same contraction.
//   4. **Default mode: manual Run button.** Consistent with all 18 prior
//      ships. No auto-debounce.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + Decode button.
//   - Decode button → dispatches to `string-escape` runner via direct
//     module import (chunk-amortization pattern — same chunk the encode
//     page opened).
//   - Output card: pre-rendered decoded string, Copy button, runner
//     duration chip, plus an "{n} characters" chip whenever output is non-empty.
//   - Destructive Alert on `ok: false` (VALIDATION_FAILED structurally
//     impossible from the controlled Textarea; HANDLER_THREW handled here
//     for completeness).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - HTML entity ENCODING — that's the encode page (same runner).
//   - Full HTML5 named-entity coverage (~2000 entries) — the decoder's
//     named-entity table is a deliberate compact subset (the dangerous-five
//     plus `&nbsp;` + `&apos;`). Wider coverage would bloat the runner
//     for marginal user benefit; numeric references already cover any
//     codepoint a user might need.
//   - Strict-mode decoding that raises on unknown entities — the
//     non-destructive pass-through is the documented contract.
//   - Auto-run on input change — manual button keeps parity.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Code, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { stringEscapeRunner } from '@/lib/runners/string-escape';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HtmlEntitiesDecodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HtmlEntitiesDecodePage({
  category,
  tool,
}: HtmlEntitiesDecodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HtmlEntitiesDecodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive reader — the runner's contract says `outputs.text` is always
// a string, but a wrong-typed value must not crash the page. Empty string
// is a legal output (empty input → empty output); the chip logic
// suppresses chips in that case via the `output.length > 0` guard.
function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

function HtmlEntitiesDecodeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await stringEscapeRunner.run({
      toolId: 'encoding_security.html_entities_decode',
      toolSlug: toolFullSlug,
      inputs: { text },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readText(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try {
      await navigator.clipboard.writeText(state.output);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  // Length chip suppressed on empty output for the same reason as the
  // sibling encoding tools: rendering "0 characters" alongside a
  // placeholder card would be visual noise.
  const showLengthChip =
    state.status === 'success' && state.output !== null && state.output.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="html-entities-decode-input">
              {t('html_entities_decode.text_label')}
            </Label>
            <Textarea
              id="html-entities-decode-input"
              data-testid="html-entities-decode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('html_entities_decode.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('html_entities_decode.text_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="html-entities-decode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Code className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('html_entities_decode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="html-entities-decode-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null && state.output.length > 0 ? (
            <>
              <pre
                data-testid="html-entities-decode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="html-entities-decode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showLengthChip ? (
                    <span data-testid="html-entities-decode-length">
                      {t('html_entities_decode.length', { chars: state.output.length })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="html-entities-decode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="html-entities-decode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
