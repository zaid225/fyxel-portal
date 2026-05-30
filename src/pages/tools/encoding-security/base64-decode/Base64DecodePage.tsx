// Base64 Decode page (TOOL-encoding_security.base64_decode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.base64_decode` tool. Second
// shipped tool in the `encoding_security` category — amortizes against the
// `encoding_security-runner` chunk already paid for by `base64_encode`. The
// page is the natural inverse of Base64EncodePage and reuses the same Card
// + Textarea + Button + Output composition.
//
// Runner contract pins (`src/lib/runners/encoding_security-runner.ts:314`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` accepts `''` as a
//      valid empty string and the runner returns `{ text: '' }`. The page
//      treats empty output identically to base64_encode: placeholder
//      visible, no `<pre>`, no chips.
//   2. NO `url_safe` input — the runner auto-detects URL-safe alphabet via
//      `/[-_]/` regex on the input. This is intentionally simpler than the
//      encode page (which has a Switch) because the URL-safe variant is
//      lossless w.r.t. the standard alphabet so a single decoder branch
//      covers both inputs without user disambiguation.
//   3. Two output shapes for the success path:
//        a) UTF-8 path: `{ text: <decoded utf-8 string> }` — the normal
//           case for text-in / text-out.
//        b) Binary fallback: `{ text: <hex-string>, encoding: 'hex',
//           note: 'Input is not valid UTF-8; …' }` — when the decoded
//           bytes are not valid UTF-8 (binary data, raw key material,
//           PNG headers, etc.). The page detects `outputs.encoding ===
//           'hex'` and surfaces a non-destructive info Alert + a "hex"
//           encoding chip so the user understands why the output looks
//           like a hex blob instead of readable text.
//   4. Invalid base64 input throws `ValidationError('Invalid base64
//      input')` from `base64ToBytes()` / `base64UrlToBytes()`. The page
//      receives `errorCode: 'VALIDATION_FAILED'` and renders the runner's
//      message verbatim in the destructive Alert (matches the json_data
//      family's pattern for surfaceable parse errors).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (`text`) + Decode button. No URL-safe Switch.
//   - Decode button → dispatches to `encoding_security-runner` via direct
//     module import (chunk-amortization pattern; never the registry barrel).
//   - Output card: pre-rendered decoded text, Copy button, runner duration
//     chip, plus a "Decoded N bytes" chip (UTF-8 byte count of the
//     decoded output, for parity with the encode page's "Encoded N bytes"
//     chip) whenever output is non-empty.
//   - Hex-fallback notice Alert + "hex" badge chip surface when the runner
//     returns `outputs.encoding === 'hex'`. The Alert uses the default
//     variant (informational), not destructive — a binary input is not an
//     error, just a different rendering mode.
//   - Destructive Alert on `ok: false` (VALIDATION_FAILED for malformed
//     base64; HANDLER_THREW for unexpected runtime errors).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - File-download for binary output (so users can save raw bytes as a
//     file) — Batch 04 file-output PRD; for now hex + Copy is the only
//     binary egress path.
//   - Auto-run on input change — manual button keeps parity with encode.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Unlock, Info } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface Base64DecodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Base64DecodePage({ category, tool }: Base64DecodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Base64DecodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  encoding: 'utf-8' | 'hex' | null;
  note: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  encoding: null,
  note: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive readers — the runner's contract says `outputs.text` is always
// a string and `outputs.encoding` is either absent (UTF-8 path) or the
// literal string `'hex'` (binary fallback). Wrong-typed values must not
// crash the page; we coerce to the closest safe default.
function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

function readEncoding(outputs: unknown): 'utf-8' | 'hex' {
  if (!outputs || typeof outputs !== 'object') return 'utf-8';
  const v = (outputs as Record<string, unknown>).encoding;
  return v === 'hex' ? 'hex' : 'utf-8';
}

function readNote(outputs: unknown): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).note;
  return typeof v === 'string' && v.length > 0 ? v : null;
}

// UTF-8 byte count of the decoded output. Used by the "Decoded N bytes"
// chip — for hex-fallback output the chip surfaces hex-string length
// (i.e. 2× byte count) which is technically the rendered size, but for
// readable UTF-8 it matches the user's intuition (emoji counts as 4 bytes).
function utf8ByteSize(s: string): number {
  try {
    return new TextEncoder().encode(s).length;
  } catch {
    return s.length;
  }
}

function Base64DecodeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      encoding: null,
      note: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.base64_decode',
      toolSlug: toolFullSlug,
      inputs: { text },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readText(result.outputs),
        encoding: readEncoding(result.outputs),
        note: readNote(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        encoding: null,
        note: null,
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

  // Empty output → use the shell's placeholder branch (no chips, no <pre>).
  // Mirrors base64_encode for cross-tool consistency.
  const outputBytes = state.output !== null ? utf8ByteSize(state.output) : 0;
  const showBytesChip =
    state.status === 'success' && state.output !== null && state.output.length > 0;
  const showHexFallback = state.status === 'success' && state.encoding === 'hex';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="base64-decode-input">{t('base64_decode.text_label')}</Label>
            <Textarea
              id="base64-decode-input"
              data-testid="base64-decode-input"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('base64_decode.text_placeholder')}
              spellCheck={false}
              className="resize-y break-all font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('base64_decode.text_help')}</p>
          </div>
          <div>
            <Button
              data-testid="base64-decode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Unlock className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('base64_decode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="base64-decode-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      {showHexFallback ? (
        <Alert data-testid="base64-decode-hex-notice">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('base64_decode.hex_fallback_title')}</AlertTitle>
          <AlertDescription>
            {state.note ?? t('base64_decode.hex_fallback_description')}
          </AlertDescription>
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
                data-testid="base64-decode-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="base64-decode-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.encoding === 'hex' ? (
                    <span
                      data-testid="base64-decode-encoding"
                      className="rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider"
                    >
                      {t('base64_decode.encoding_hex_chip')}
                    </span>
                  ) : null}
                  {showBytesChip ? (
                    <span data-testid="base64-decode-bytes">
                      {t('base64_decode.bytes', { bytes: outputBytes })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="base64-decode-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="base64-decode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
