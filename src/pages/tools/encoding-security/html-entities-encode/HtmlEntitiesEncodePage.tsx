// HTML Entities Encode page (TOOL-encoding_security.html_entities_encode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.html_entities_encode` tool.
// Sixth shipped tool in the `encoding_security` category and the FIRST UI
// page wired to `stringEscapeRunner` — opens the string-escape runner chunk
// for the bundle graph. Subsequent string-escape tools
// (html_entities_decode, xml_entity_encode, js_string_escape, regex_escape)
// will share this chunk at near-zero marginal bundle cost, the same way
// base64_encode opened the encoding_security-runner chunk that
// base64_decode / url_encode / url_decode / jwt_decode then amortized
// against.
//
// Runner contract pins (`src/lib/runners/string-escape.ts:118`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` accepts `''` as a
//      valid empty string and the runner returns `{ text: '' }`. The page
//      treats empty output identically to url_encode / url_decode /
//      base64_*: placeholder visible, no `<pre>`, no chips. This is the
//      "empty-input branch" the smoke test pins at both the runner-direct
//      and page-level surfaces. Distinct from `jwt_decode`, where the
//      empty-input branch is an ERROR branch.
//   2. Output shape `{ text: string }` — always present, always a string.
//      The page reads `result.outputs.text` defensively via `readText`
//      (defaults to empty string when wrong-typed).
//   3. Encoder replaces the OWASP "dangerous five" (`& < > " '`) with
//      their canonical entity forms (`&amp; &lt; &gt; &quot; &#39;`). All
//      other characters — including non-ASCII text, emoji, CJK — pass
//      through unchanged. This is the FIRST shipped encoder/escape page
//      whose contract is a fixed character → fixed string mapping (vs.
//      percent-encoding ranges or base64 base alphabets).
//   4. `'` → `&#39;` (numeric), NOT `&apos;`. The runner enforces this
//      because `&apos;` is XML-only — not in the HTML 4.01 entity set —
//      and breaks rendering in older HTML parsers. The page's `text_help`
//      copy documents this for users so the canonical-entity choice is
//      discoverable without reading the runner source. The apostrophe pin
//      test in the smoke suite locks this byte-identical decision in.
//   5. Encode-only, no decode round-trip in this page. Decoding is a
//      separate ship (`html_entities_decode`, same `string-escape` runner,
//      already implemented in `string-escape.ts:141`, not yet shipped as
//      a UI page). Round-trip safety between the two is contract-tested
//      at the runner surface here (test #7) so we lock the encode/decode
//      pair as a reversible contract for the string-escape runner — the
//      convention every future encode/decode pair (xml, js-string, regex)
//      under this runner will reuse.
//
// Load-bearing design decisions
// ─────────────────────────────────────────────────────────────────────────
//   1. **Single-textarea + single-output Card layout** — no Select
//      (unlike url_encode which has a component/uri mode toggle), no
//      Alert disclaimer (unlike jwt_decode's unverified note). The
//      simplest of the encoding_security pages so far; sets the
//      convention for future single-knob escape primitives.
//   2. **`Code` icon (lucide-react)** — semantic for HTML/markup, and
//      visually distinct from `Lock` (base64), `Link2` (URL), `KeyRound`
//      (JWT). Keeps the sibling-tool nav scannable.
//   3. **Length chip in CHARACTERS, not bytes** — matches `url_encode`/
//      `url_decode` convention. The semantically meaningful metric for
//      an HTML-entity output is "how many characters did this expand
//      to" — entities expand char count nonlinearly (`<` → `&lt;` is
//      1 → 4 chars), not byte count. A bytes chip would be a less
//      legible measurement of the same expansion phenomenon.
//   4. **Default mode: manual Run button.** Consistent with all 17 prior
//      ships. No auto-debounce.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + Encode button. No mode Select. No
//     disclaimer Alert. The minimal escape-primitive page shape.
//   - Encode button → dispatches to `string-escape` runner via direct
//     module import (chunk-amortization pattern; never the registry barrel).
//   - Output card: pre-rendered HTML-encoded string, Copy button, runner
//     duration chip, plus an "{n} characters" chip whenever output is non-empty.
//   - Destructive Alert on `ok: false` (VALIDATION_FAILED structurally
//     impossible from the controlled Textarea; HANDLER_THREW handled here
//     for completeness).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - HTML entity DECODING — that's a separate ship (`html_entities_decode`,
//     same string-escape runner).
//   - Full HTML5 named-entity coverage (~2000 entries) — encoder only
//     emits the dangerous-five canonical forms; that's the right minimum
//     for safe HTML interpolation. Wider coverage would expand the runner
//     surface without making text any safer.
//   - Attribute-quote-aware encoding (different escape sets for `'`-quoted
//     vs `"`-quoted attribute values) — out of scope; the dangerous-five
//     set is safe for BOTH attribute contexts.
//   - Auto-run on input change — manual button keeps parity with the
//     sibling encoding tools.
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

export interface HtmlEntitiesEncodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HtmlEntitiesEncodePage({
  category,
  tool,
}: HtmlEntitiesEncodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HtmlEntitiesEncodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function HtmlEntitiesEncodeBody({ toolFullSlug }: BodyProps) {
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
      toolId: 'encoding_security.html_entities_encode',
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
            <Label htmlFor="html-entities-encode-input">
              {t('html_entities_encode.text_label')}
            </Label>
            <Textarea
              id="html-entities-encode-input"
              data-testid="html-entities-encode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('html_entities_encode.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('html_entities_encode.text_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="html-entities-encode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Code className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('html_entities_encode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="html-entities-encode-error">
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
                data-testid="html-entities-encode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="html-entities-encode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showLengthChip ? (
                    <span data-testid="html-entities-encode-length">
                      {t('html_entities_encode.length', { chars: state.output.length })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="html-entities-encode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="html-entities-encode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
