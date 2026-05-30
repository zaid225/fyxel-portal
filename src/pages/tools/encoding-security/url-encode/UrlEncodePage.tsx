// URL Encode page (TOOL-encoding_security.url_encode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.url_encode` tool. Third
// shipped tool in the `encoding_security` category — amortizes against the
// `encoding_security-runner` chunk already paid for by `base64_encode` and
// `base64_decode`. Reuses the Card + Textarea + Select + Button + Output
// composition established by the sibling encoding pages and the
// CSV-to-JSON delimiter Select pattern.
//
// Runner contract pins (`src/lib/runners/encoding_security-runner.ts:328`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` accepts `''` as a
//      valid empty string and the runner returns `{ text: '' }`. The page
//      treats empty output identically to base64_encode / base64_decode:
//      placeholder visible, no `<pre>`, no chips. This is the "empty-input
//      branch" the smoke test pins.
//   2. Optional input `mode: 'component' | 'uri'`, default `'component'`.
//      The runner reads it via `asString(inputs.mode, 'component')` and
//      only branches into `encodeURI` when the value is the literal string
//      `'uri'`. ANY OTHER value — including `'component'`, unknown strings
//      like `'banana'`, or absent — falls through to
//      `encodeURIComponent`. This is the "mode fallthrough rule" pinned
//      by the runner-direct test. A future runner refactor that throws on
//      unknown modes would break the documented contract and the test
//      catches it at the runner surface.
//   3. Output shape `{ text: string }` — always present, always a string.
//      The page reads `result.outputs.text` defensively via `readText`
//      (defaults to empty string when wrong-typed).
//   4. This page does NOT do percent-DECODING — that's the future
//      `url_decode` tool (already-implemented runner handler at
//      `encoding_security-runner.ts:338`, not yet shipped as a UI page).
//      Users who paste an already-encoded string into this page will
//      get a double-encoded output. The placeholder copy hints at this
//      via the "Paste or type the text you want to URL-encode" framing.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + mode <Select> (component | uri) + Encode
//     button. Mode defaults to `'component'` — the safest behavior for
//     query-string values, which is the dominant use case for percent-
//     encoding. URI mode is the niche path (encoding a whole URL).
//   - Encode button → dispatches to `encoding_security-runner` via direct
//     module import (chunk-amortization pattern; never the registry barrel).
//   - Output card: pre-rendered percent-encoded string, Copy button, runner
//     duration chip, plus an "{n} characters" chip whenever output is non-empty.
//   - Destructive Alert on `ok: false` (VALIDATION_FAILED structurally
//     impossible from the controlled Textarea; HANDLER_THREW handled here
//     for completeness).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - URL-DECODING — that's a separate ship (`url_decode`).
//   - Custom char whitelist (only-encode-these-chars) — runner doesn't
//     expose it; potential Batch 04 follow-up.
//   - Auto-run on input change — manual button keeps parity with the
//     sibling encoding tools.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Link2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface UrlEncodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

/**
 * Mode option values that match the runner's branch logic 1:1.
 *  - `'component'` → `encodeURIComponent` (percent-encodes every reserved
 *    character; safe for query-string values, form fields, path segments).
 *  - `'uri'` → `encodeURI` (preserves URL structural chars `:/?#&=`; safe
 *    for encoding a whole URL where you want the syntax to stay readable).
 *
 * The runner's `asString(inputs.mode, 'component')` falls through to
 * `encodeURIComponent` for anything other than the literal `'uri'`, so
 * adding more options here without runner support would silently use
 * component-mode. Keep the two values aligned with the runner branch.
 */
const MODE_OPTIONS = [
  { value: 'component', labelKey: 'component' as const },
  { value: 'uri', labelKey: 'uri' as const },
];

type ModeValue = (typeof MODE_OPTIONS)[number]['value'];

export default function UrlEncodePage({ category, tool }: UrlEncodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UrlEncodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function UrlEncodeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ModeValue>('component');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.url_encode',
      toolSlug: toolFullSlug,
      inputs: { text, mode },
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
  // sibling bytes chips on base64_*: rendering "0 characters" alongside
  // a placeholder card would be visual noise.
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
            <Label htmlFor="url-encode-input">{t('url_encode.text_label')}</Label>
            <Textarea
              id="url-encode-input"
              data-testid="url-encode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('url_encode.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('url_encode.text_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="url-encode-mode">{t('url_encode.mode_label')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as ModeValue)}>
              <SelectTrigger
                id="url-encode-mode"
                data-testid="url-encode-mode"
                className="w-full sm:w-[28rem]"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {t(`url_encode.mode_options.${opt.labelKey}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('url_encode.mode_help')}</p>
          </div>
          <div>
            <Button
              data-testid="url-encode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('url_encode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="url-encode-error">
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
                data-testid="url-encode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="url-encode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showLengthChip ? (
                    <span data-testid="url-encode-length">
                      {t('url_encode.length', { chars: state.output.length })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="url-encode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="url-encode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
