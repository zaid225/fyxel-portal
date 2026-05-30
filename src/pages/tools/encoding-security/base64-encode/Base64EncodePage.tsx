// Base64 Encode page (TOOL-encoding_security.base64_encode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.base64_encode` tool. First
// shipped tool in the `encoding_security` category — pays the one-time
// `encoding_security-runner` chunk cost. The next encoding_security ships
// (base64_decode, url_encode/decode, jwt_decode, …) amortize against this
// same runner module.
//
// Runner contract pins (`src/lib/runners/encoding_security-runner.ts:305`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` throws
//      `ValidationError` only when the value is not a string — empty
//      string `''` is VALID and yields empty base64 `''`. The UI hides
//      output chips when the result is empty so the user doesn't see a
//      bare blank `<pre>` with confusing chips.
//   2. Optional input `url_safe: boolean`, defaults to `false`. When
//      `true` the runner substitutes `+→-`, `/→_`, and strips trailing
//      `=` padding. The Switch state maps 1:1 to this input.
//   3. Output shape `{ text: string }` — always present, always a string.
//      The page reads `result.outputs.text` defensively (defaults to
//      empty string when wrong-typed).
//   4. UTF-8 encoding is handled inside the runner via `TEXT_ENCODER` —
//      multi-byte characters (emoji, CJK) round-trip cleanly. The
//      "Encoded N bytes" chip surfaces the UTF-8 byte count, not the
//      JS string length, so users get the correct payload size.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + URL-safe <Switch> + Encode button.
//   - Encode button → dispatches to `encoding_security-runner` via direct
//     module import (same chunk-amortization pattern as the json_data
//     family — never import from the registry barrel).
//   - Output card: pre-rendered base64 string, Copy button, runner
//     duration chip, plus an "Encoded N bytes (UTF-8)" chip whenever
//     the output is non-empty.
//   - Destructive Alert on `ok: false` (covers the rare HANDLER_THREW
//     branch; VALIDATION_FAILED is structurally impossible from the
//     page's controlled Textarea, but the alert handles it regardless).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - File upload (encode binary file → base64) — Batch 04 file-input PRD.
//   - Auto-run on input change — manual button keeps parity with the
//     json_data family and avoids re-encoding large pastes on every key.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Lock } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface Base64EncodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Base64EncodePage({ category, tool }: Base64EncodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Base64EncodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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
// a string, but a wrong-typed value should not crash the page. Empty
// string is a legal output (empty input → empty base64); the chip
// logic suppresses the bytes chip in that case.
function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

// UTF-8 byte count for the encoded output. Used by the "Encoded N bytes"
// chip — base64 expands input by ~4/3, so this is the canonical "payload
// size" number a user wants. JS string `.length` would be wrong for the
// input (multi-byte chars count as 1), so we use TextEncoder for both.
function utf8ByteSize(s: string): number {
  try {
    return new TextEncoder().encode(s).length;
  } catch {
    return s.length;
  }
}

function Base64EncodeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [urlSafe, setUrlSafe] = useState(false);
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
      toolId: 'encoding_security.base64_encode',
      toolSlug: toolFullSlug,
      inputs: { text, url_safe: urlSafe },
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

  // Show the bytes chip only when there's actually output to measure.
  // Empty-input → empty-output runs as success but with no meaningful
  // size; rendering "Encoded 0 bytes" would be noise.
  const outputBytes = state.output !== null ? utf8ByteSize(state.output) : 0;
  const showBytesChip = state.status === 'success' && state.output !== null && state.output.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="base64-encode-input">{t('base64_encode.text_label')}</Label>
            <Textarea
              id="base64-encode-input"
              data-testid="base64-encode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('base64_encode.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('base64_encode.text_help')}</p>
          </div>
          <div className="flex items-start gap-3">
            <Switch
              id="base64-encode-url-safe"
              data-testid="base64-encode-url-safe"
              checked={urlSafe}
              onCheckedChange={setUrlSafe}
            />
            <div className="space-y-0.5">
              <Label htmlFor="base64-encode-url-safe" className="cursor-pointer">
                {t('base64_encode.url_safe_label')}
              </Label>
              <p className="text-xs text-muted-foreground">{t('base64_encode.url_safe_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="base64-encode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Lock className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('base64_encode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="base64-encode-error">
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
                data-testid="base64-encode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="base64-encode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {showBytesChip ? (
                    <span data-testid="base64-encode-bytes">
                      {t('base64_encode.bytes', { bytes: outputBytes })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="base64-encode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="base64-encode-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
