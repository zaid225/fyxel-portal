// JWT Decode page (TOOL-encoding_security.jwt_decode — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `encoding_security.jwt_decode` tool. Fifth
// shipped tool in the `encoding_security` category — amortizes against
// the `encoding_security-runner` chunk already paid for by `base64_encode`,
// `base64_decode`, `url_encode`, and `url_decode`. This is the FIRST
// shipped tool whose runner emits multiple display-worthy fields (header
// + payload + signature) instead of a single `text` output, and therefore
// establishes the **2-output-panel UX convention** that future multi-output
// tools (color_converter emitting hex+rgb+hsl, contrast_checker emitting
// AA/AAA verdicts, regex_tester emitting matches+groups, etc.) will reuse.
//
// Runner contract pins (`src/lib/runners/encoding_security-runner.ts:355`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `token: string`. `requireString()` raises
//      `ValidationError("Required input 'token' must be a string")` when
//      missing; the dispatcher maps it to `errorCode: 'VALIDATION_FAILED'`.
//      Empty string IS a valid string under `requireString`, but the JWT
//      decoder then fails the 3-segment split (empty string has 1 segment)
//      → also VALIDATION_FAILED. So the empty-input branch is the ERROR
//      branch on this tool (unlike url_decode, where empty input is a
//      legal empty-output success). The page renders an Error Alert when
//      the user clicks Decode with a blank token.
//   2. Output shape on success: `{ header: unknown, payload: unknown,
//      signature: string, verified: false, note: string }`. `header` and
//      `payload` are already-parsed JSON VALUES (the runner does
//      `JSON.parse(TextDecoder.decode(base64UrlToBytes(seg)))` for each).
//      The page pretty-prints them with `JSON.stringify(value, null, 2)`
//      via the `readJson` defensive helper. `signature` is the raw
//      base64url segment from the JWT — rendered as a separate inline
//      read-only field with its own copy button (NOT in a Card; not
//      a JSON panel).
//   3. `verified: false` is hardcoded — this tool deliberately does NOT
//      verify the cryptographic signature. The "unverified note"
//      info-Alert is the load-bearing disclaimer that distinguishes this
//      from a JWT *verifier* and is rendered ALWAYS on a successful
//      decode (i18n key `jwt_decode.unverified_note`).
//   4. Error paths (`runner.ts:355-373`):
//        - Wrong segment count (`parts.length !== 3`) →
//          `ValidationError('JWT must have 3 dot-separated segments
//          (header.payload.signature)')` → VALIDATION_FAILED.
//        - Header base64/JSON parse failure →
//          `ValidationError('Invalid JWT header: …')` → VALIDATION_FAILED.
//        - Payload base64/JSON parse failure →
//          `ValidationError('Invalid JWT payload: …')` → VALIDATION_FAILED.
//      All three surface in the destructive Alert below the Decode button
//      via the same `error_validation` blurb selector used by url_decode /
//      base64_decode / json_format.
//
// Load-bearing design decisions (NEW conventions established by this ship)
// ─────────────────────────────────────────────────────────────────────────
//   1. **Two output Cards, not one.** Header and Payload render in two
//      separate Cards stacked vertically. Each has its own Copy button.
//      This is the **2-output-panel UX convention** — first instance.
//      Future tools with multiple display-worthy fields follow the same
//      pattern (one Card per logical field; each Card has its own Copy +
//      meta chips).
//   2. **JSON pretty-printing via `JSON.stringify(value, null, 2)`.**
//      The runner returns already-parsed values; the page formats them
//      with 2-space indent for the `<pre>` display. Each Copy button
//      copies the pretty-printed string verbatim (matches json_format's
//      output ergonomics).
//   3. **Defensive readers** (`readJson`, `readSignature`). Same shape
//      as url_decode's `readText` — return `null` on wrong-shape outputs.
//      The page renders the placeholder branch only when BOTH panels are
//      null (extremely defensive; in normal operation the runner always
//      returns parsed objects).
//   4. **"Signature not verified" info-Alert** (default variant, NOT
//      destructive). Rendered ALWAYS on success — the load-bearing
//      disclaimer. Distinguishes this tool from a verifier.
//   5. **Signature as a separate read-only field** (single-line,
//      `font-mono`, truncated, with its own Copy button). Rendered inline
//      under the unverified-note Alert, NOT in a Card. The signature is
//      opaque base64url ciphertext — it isn't pretty-printed JSON.
//   6. **NO bytes chip on JSON panels** — line count is the meaningful
//      metric for pretty-printed JSON. Duration chip stays.
//   7. **Default mode: manual Run button.** Consistent with all 16 prior
//      ships. No auto-debounce.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Signature verification (this is explicitly a read-only inspector).
//     A separate `jwt_verify` tool can land later with a public-key input.
//   - JWKS lookup / OAuth provider discovery — out of scope for the
//     decode tool.
//   - Algorithm-aware UI hinting ("HS256 uses HMAC", "RS256 uses RSA") —
//     potential Batch 04 polish if user telemetry shows demand.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, KeyRound, Info } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JwtDecodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JwtDecodePage({ category, tool }: JwtDecodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JwtDecodeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  /** Pretty-printed header JSON (2-space indent), or null on shape mismatch. */
  header: string | null;
  /** Pretty-printed payload JSON (2-space indent), or null on shape mismatch. */
  payload: string | null;
  /** Raw base64url signature segment, or null on shape mismatch. */
  signature: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  header: null,
  payload: null,
  signature: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive reader — the runner's contract says `header` and `payload`
// are parsed JSON values (objects in normal use). Pretty-print with
// 2-space indent. Returns null on truly wrong shapes (e.g., `undefined`)
// so the page renders the placeholder branch instead of "undefined".
function readJson(outputs: unknown, key: 'header' | 'payload'): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  if (v === undefined) return null;
  try {
    return JSON.stringify(v, null, 2);
  } catch {
    return null;
  }
}

// Defensive reader for the raw base64url signature segment. Returns null
// on wrong-typed values so the inline signature block can be skipped.
function readSignature(outputs: unknown): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).signature;
  return typeof v === 'string' ? v : null;
}

function countLines(s: string): number {
  // Pretty-printed JSON ends with `}` or `]` — no trailing newline. The
  // chip's user-facing meaning is "how many lines you'll see in the
  // <pre>", which is `split('\n').length`.
  return s.split('\n').length;
}

function JwtDecodeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [token, setToken] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      header: null,
      payload: null,
      signature: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.jwt_decode',
      toolSlug: toolFullSlug,
      inputs: { token },
    });

    if (result.ok) {
      setState({
        status: 'success',
        header: readJson(result.outputs, 'header'),
        payload: readJson(result.outputs, 'payload'),
        signature: readSignature(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        header: null,
        payload: null,
        signature: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function copyText(value: string | null) {
    if (value === null) return;
    try {
      await navigator.clipboard.writeText(value);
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

  const hasAnyOutput =
    state.status === 'success' && (state.header !== null || state.payload !== null);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="jwt-decode-token">{t('jwt_decode.token_label')}</Label>
            <Textarea
              id="jwt-decode-token"
              data-testid="jwt-decode-token"
              rows={6}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder={t('jwt_decode.token_placeholder')}
              spellCheck={false}
              className="resize-y break-all font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('jwt_decode.token_help')}</p>
          </div>
          <div>
            <Button
              data-testid="jwt-decode-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('jwt_decode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jwt-decode-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      {state.status === 'success' ? (
        <Alert data-testid="jwt-decode-unverified-note">
          <Info className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('jwt_decode.unverified_note.title')}</AlertTitle>
          <AlertDescription>
            {t('jwt_decode.unverified_note.description')}
          </AlertDescription>
        </Alert>
      ) : null}

      {hasAnyOutput ? (
        <>
          {state.header !== null ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('jwt_decode.header_heading')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <pre
                  data-testid="jwt-decode-header-output"
                  className="max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
                >
                  {state.header}
                </pre>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(state.header)}
                    data-testid="jwt-decode-header-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span data-testid="jwt-decode-header-lines">
                      {t('jwt_decode.lines_header', { lines: countLines(state.header) })}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {state.payload !== null ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{t('jwt_decode.payload_heading')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <pre
                  data-testid="jwt-decode-payload-output"
                  className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
                >
                  {state.payload}
                </pre>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => copyText(state.payload)}
                    data-testid="jwt-decode-payload-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span data-testid="jwt-decode-payload-lines">
                      {t('jwt_decode.lines_payload', { lines: countLines(state.payload) })}
                    </span>
                    {state.durationMs !== null ? (
                      <span data-testid="jwt-decode-duration">
                        {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                      </span>
                    ) : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {state.signature !== null ? (
            <div className="space-y-2">
              <Label htmlFor="jwt-decode-signature-output">
                {t('jwt_decode.signature_label')}
              </Label>
              <div className="flex flex-wrap items-center gap-3">
                <div
                  id="jwt-decode-signature-output"
                  data-testid="jwt-decode-signature-output"
                  className="min-w-0 flex-1 truncate rounded-md border bg-muted/30 px-3 py-2 font-mono text-xs"
                  title={state.signature}
                >
                  {state.signature}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => copyText(state.signature)}
                  data-testid="jwt-decode-signature-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : state.status === 'success' || state.status === 'idle' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
          </CardHeader>
          <CardContent>
            <p
              className="text-sm text-muted-foreground"
              data-testid="jwt-decode-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
