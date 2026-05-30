// MD5 Hash page (TOOL-encoding_security.md5_hash — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST tool in the `hash-generator` runner family. Pays the one-time
// `hash-generator` chunk cost; the next 3 hash ships
// (sha1_hash / sha256_hash / sha512_hash) amortize against this same
// runner module. Establishes the hash UX shape: single Textarea (text) +
// `<Select>` (format: hex / base64) + Compute button → single hex/base64
// `<pre>` output.
//
// Runner contract pins (`src/lib/runners/hash-generator.ts:285` for md5)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` throws
//      `ValidationError` only when the value is NOT a string — empty
//      string `''` is VALID and yields the well-known empty-input MD5
//      `d41d8cd98f00b204e9800998ecf8427e`. The page therefore allows
//      Compute with an empty textarea and renders the empty-input digest
//      rather than gating behind a non-empty check.
//   2. Optional input `format: 'hex' | 'base64'`. Defaults to `'hex'`.
//      `normalizeFormat` lowercases + accepts `'b64'` alias; we expose
//      only `'hex'` / `'base64'` from the Select so the alias path is
//      runner-internal only.
//   3. Output shape `{ hash, algorithm, format, input_byte_length }` —
//      `hash` is always a string, `algorithm` always `'MD5'`,
//      `input_byte_length` is the TextEncoder byte count. The page reads
//      `hash` defensively (defaults to '') and re-derives byte count via
//      `TextEncoder` for chip display (matches the runner exactly).
//   4. MD5 is implemented in pure-TS (Web Crypto excludes MD5). The
//      runner header documents the cryptographic-weakness disclaimer
//      that this page surfaces in the description copy + an inline
//      Alert above the input.
//
// Load-bearing design decisions
// ─────────────────────────────────────────────────────────────────────────
//   1. **`<Textarea>` for input** — same as base64_encode / url_encode.
//      MD5 inputs are free-form text (or pasted-binary-as-text), not a
//      small numeric config like uuid_v4_generator.
//   2. **`<Select>` for format** — two options (hex, base64) is below the
//      Switch break-even point (a Switch with "hex / base64" labels
//      would be cryptic), and the Select pattern matches case_converter
//      so users get a familiar widget for "pick from a small enum."
//   3. **Inline destructive warning Alert above the input** — MD5 is
//      explicitly badged as "weak — do not use for security" in the
//      inventory + runner header. Surfacing the disclaimer BEFORE the
//      user types a password into the field is the only safe UX.
//   4. **`Hash` icon (lucide-react)** on the Compute button — distinct
//      from `Lock`/`Link2`/`Fingerprint` already used elsewhere in the
//      category; cleanly conveys "produce a hash."
//   5. **`<pre>` with `break-all`** for the output — hex/base64 has no
//      natural word breaks so `break-all` is required so long digests
//      wrap inside the card rather than overflowing.
//   6. **Two chips: "{n} bytes" (input) + "{ms}ms" (duration).** The
//      input byte chip is the most useful "what did the hash see" signal
//      for users debugging encoding mismatches (UTF-8 vs Latin-1, BOM,
//      trailing newline). Output byte count would always be 32 hex chars
//      / 24 base64 chars for MD5 — uninformative.
//   7. **Manual Compute button (no auto-run).** Matches all 20 prior
//      ships. MD5 is fast but auto-running on every keystroke is noisy
//      and inflates telemetry event volume per PRD-09.
//   8. **`plan_gate='free'` default → no `<PermissionGuard>` wrap.**
//      MD5 has no plan-gating in the inventory.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single Textarea (`text`) + format `<Select>` + Compute button.
//   - Weakness-warning Alert above the input (always visible).
//   - Output card: hex/base64 hash in a `<pre>`, Copy button, input-byte
//     chip + duration chip.
//   - Destructive Alert on `ok: false` (forward compat — empty input is
//     valid, so VALIDATION_FAILED is only reachable if the dispatcher
//     calls with `inputs: {}` which the page never does).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - File upload (hash a binary file) — Batch 04 file-input PRD.
//   - HMAC variant — `encoding_security.hmac_generator` lives in
//     `encoding_security-runner.ts` per the runner header note.
//   - Compare-against-expected ("does this hash match?") — separate tool
//     surface; would require a second input field + boolean output chip.
//   - Auto-run on input change — see decision §7.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Hash, ShieldAlert } from 'lucide-react';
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
import { hashGeneratorRunner } from '@/lib/runners/hash-generator';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type HashFormat = 'hex' | 'base64';
const FORMAT_OPTIONS: readonly HashFormat[] = Object.freeze(['hex', 'base64']);
const DEFAULT_FORMAT: HashFormat = 'hex';

export interface Md5HashPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Md5HashPage({ category, tool }: Md5HashPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Md5HashBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hash: string | null;
  inputBytes: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  hash: null,
  inputBytes: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive reader — the runner contract says `outputs.hash` is always a
// string, but a wrong-typed value should not crash the page.
function readHash(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).hash;
  return typeof v === 'string' ? v : '';
}

// Reads the runner's authoritative input byte count, falling back to a
// fresh TextEncoder measurement if the runner output is wrong-typed.
function readInputBytes(outputs: unknown, fallbackText: string): number {
  if (outputs && typeof outputs === 'object') {
    const v = (outputs as Record<string, unknown>).input_byte_length;
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  }
  try {
    return new TextEncoder().encode(fallbackText).length;
  } catch {
    return fallbackText.length;
  }
}

function Md5HashBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [format, setFormat] = useState<HashFormat>(DEFAULT_FORMAT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      hash: null,
      inputBytes: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await hashGeneratorRunner.run({
      toolId: 'encoding_security.md5_hash',
      toolSlug: toolFullSlug,
      inputs: { text, format },
    });

    if (result.ok) {
      setState({
        status: 'success',
        hash: readHash(result.outputs),
        inputBytes: readInputBytes(result.outputs, text),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        hash: null,
        inputBytes: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (!state.hash) return;
    try {
      await navigator.clipboard.writeText(state.hash);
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

  const hasOutput =
    state.status === 'success' && state.hash !== null && state.hash.length > 0;

  return (
    <div className="space-y-6">
      <Alert data-testid="md5-hash-weak-warning">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>{t('md5_hash.weak_warning_title')}</AlertTitle>
        <AlertDescription>{t('md5_hash.weak_warning_description')}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="md5-hash-input">{t('md5_hash.text_label')}</Label>
            <Textarea
              id="md5-hash-input"
              data-testid="md5-hash-input"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('md5_hash.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('md5_hash.text_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="md5-hash-format">{t('md5_hash.format_label')}</Label>
              <Select
                value={format}
                onValueChange={(v) => setFormat(v as HashFormat)}
              >
                <SelectTrigger id="md5-hash-format" data-testid="md5-hash-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`md5_hash.format_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('md5_hash.format_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="md5-hash-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Hash className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('md5_hash.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="md5-hash-error">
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
          {hasOutput ? (
            <>
              <pre
                data-testid="md5-hash-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.hash}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="md5-hash-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.inputBytes !== null ? (
                    <span data-testid="md5-hash-bytes">
                      {t('md5_hash.bytes', { bytes: state.inputBytes })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="md5-hash-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="md5-hash-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
