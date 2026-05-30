// SHA-512 Hash page (TOOL-encoding_security.sha512_hash — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FOURTH and final tool in the `hash-generator` runner family
// (md5 → sha1 → sha256 → sha512), closing the SHA-2 quartet. The
// hash-generator chunk was extracted by Rollup at the sha1_hash ship
// (~5 kB shared), so this page pays only ~5 kB of additional page-chunk
// weight, not the ~10 kB the first family member cost.
//
// Structurally a near clone of Sha256HashPage with TWO deltas:
//
//   1. **Digest sizing copy** — SHA-512 digest is 64 bytes, so hex is
//      128 chars and base64 is 88 chars (with two trailing `=`).
//      Reflected in `text_help` (empty-input digest), `format_help`,
//      and `format_options` labels.
//   2. **Toolid / algorithm / locale namespace swaps** — `sha512_hash`
//      everywhere, runner dispatches on `'SHA-512'` (with the dash, per
//      Web Crypto naming) which sha256Hash already factored into the
//      shared `subtleDigest()` helper at hash-generator.ts:279.
//
// NO weakness warning — SHA-512 is part of the SHA-2 family and is
// currently strong (NIST SP 800-131A still classifies SHA-512 as
// "acceptable" through 2030+). Same disposition as SHA-256: no Alert,
// no `weak_warning_*` i18n keys, no matching test spec.
//
// Runner contract pins (`src/lib/runners/hash-generator.ts:322` sha512Hash)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. Empty string `''` is VALID and
//      yields the well-known empty-input SHA-512
//      `cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e`.
//   2. Optional input `format: 'hex' | 'base64'`. Defaults to `'hex'`.
//   3. Output shape `{ hash, algorithm, format, input_byte_length }`.
//      `algorithm` is the literal string `'SHA-512'` (with the dash, per
//      Web Crypto naming) — NOT `'SHA512'`.
//   4. `input_byte_length` is the TextEncoder byte count.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.
// SHA-512 has no plan-gating in the inventory.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Hash } from 'lucide-react';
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

export interface Sha512HashPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Sha512HashPage({ category, tool }: Sha512HashPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Sha512HashBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function Sha512HashBody({ toolFullSlug }: BodyProps) {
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
      toolId: 'encoding_security.sha512_hash',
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
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sha512-hash-input">{t('sha512_hash.text_label')}</Label>
            <Textarea
              id="sha512-hash-input"
              data-testid="sha512-hash-input"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('sha512_hash.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('sha512_hash.text_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sha512-hash-format">{t('sha512_hash.format_label')}</Label>
              <Select
                value={format}
                onValueChange={(v) => setFormat(v as HashFormat)}
              >
                <SelectTrigger id="sha512-hash-format" data-testid="sha512-hash-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`sha512_hash.format_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('sha512_hash.format_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="sha512-hash-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Hash className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('sha512_hash.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sha512-hash-error">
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
                data-testid="sha512-hash-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.hash}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="sha512-hash-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.inputBytes !== null ? (
                    <span data-testid="sha512-hash-bytes">
                      {t('sha512_hash.bytes', { bytes: state.inputBytes })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="sha512-hash-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="sha512-hash-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
