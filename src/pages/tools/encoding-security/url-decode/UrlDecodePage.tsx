// URL Decode page (TOOL-encoding_security.url_decode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.url_decode` tool. Fourth
// shipped tool in the `encoding_security` category — amortizes against the
// `encoding_security-runner` chunk already paid for by `base64_encode`,
// `base64_decode`, and `url_encode`. The page is the natural inverse of
// UrlEncodePage and reuses the same Card + Textarea + Button + Output
// composition. Mirrors the no-mode-input shape of Base64DecodePage
// (single decoder branch — see contract pin #2 below).
//
// Runner contract pins (`src/lib/runners/encoding_security-runner.ts:338`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` accepts `''` as a
//      valid empty string and the runner returns `{ text: '' }`. The page
//      treats empty output identically to base64_decode / url_encode:
//      placeholder visible, no `<pre>`, no chips. This is the "empty-input
//      branch" the smoke test pins.
//   2. NO `mode` input — `decodeURIComponent` correctly inverts BOTH
//      `encodeURI` and `encodeURIComponent` output. encodeURI's
//      pass-through characters (`:/?#&=+$,!*'();`) decode trivially as
//      themselves because they were never percent-encoded; encodeURIComponent's
//      percent-encoded reserved chars reverse normally. A single decoder
//      branch is sufficient — this is intentionally simpler than the
//      encode page (which has a Select). Surfaced in the page header copy
//      so users picking the encode-mode mental model don't look for a
//      mode toggle that doesn't exist.
//   3. Output shape `{ text: string }` — always present, always a string.
//      The page reads `result.outputs.text` defensively via `readText`
//      (defaults to empty string when wrong-typed). Same shape as
//      url_encode — no hex-fallback path here because `decodeURIComponent`
//      always returns a UTF-16 JS string by construction.
//   4. Malformed input throws `ValidationError('Invalid URL-encoded
//      input: <decodeURIComponent's message>')`. Triggered by lone `%`,
//      truncated `%X`, or non-hex `%XX` like `%ZZ`. The runner returns
//      `errorCode: 'VALIDATION_FAILED'` and the page renders the runner's
//      message verbatim in the destructive Alert below the title (matches
//      the base64_decode + json_data family pattern for surfaceable parse
//      errors). This is the VALIDATION_FAILED branch the smoke test pins
//      at both the runner-direct and page-level surfaces — a branch
//      url_encode never has because encodeURI/encodeURIComponent are
//      total functions over JS strings.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + Decode button. No mode Select.
//   - Decode button → dispatches to `encoding_security-runner` via direct
//     module import (chunk-amortization pattern; never the registry barrel).
//   - Output card: pre-rendered decoded text, Copy button, runner duration
//     chip, plus an "{n} characters" chip (character count of decoded
//     output — matches url_encode's chip convention; the user's natural
//     metric for decoded text is character count, not byte count, even
//     though multi-byte UTF-8 may decode into more chars-per-byte than 1:1).
//   - Destructive Alert on `ok: false` (VALIDATION_FAILED for malformed
//     percent sequences; HANDLER_THREW for unexpected runtime errors).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Re-encode toggle / "show as URL-encoded" view — out of scope; that
//     round-trip exists in the inverse page (url_encode) one click away.
//   - Multi-pass auto-decode (decode-until-stable for double-encoded
//     strings) — runner doesn't expose it; potential Batch 04 follow-up
//     if user telemetry shows demand.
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface UrlDecodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function UrlDecodePage({ category, tool }: UrlDecodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UrlDecodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function UrlDecodeBody({ toolFullSlug }: BodyProps) {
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

    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.url_decode',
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

  // Length chip suppressed on empty output for the same reason as
  // url_encode: rendering "0 characters" alongside a placeholder card
  // would be visual noise.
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
            <Label htmlFor="url-decode-input">{t('url_decode.text_label')}</Label>
            <Textarea
              id="url-decode-input"
              data-testid="url-decode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('url_decode.text_placeholder')}
              spellCheck={false}
              className="resize-y break-all font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('url_decode.text_help')}</p>
          </div>
          <div>
            <Button
              data-testid="url-decode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Link2 className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('url_decode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="url-decode-error">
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
                data-testid="url-decode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="url-decode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showLengthChip ? (
                    <span data-testid="url-decode-length">
                      {t('url_decode.length', { chars: state.output.length })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="url-decode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="url-decode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
