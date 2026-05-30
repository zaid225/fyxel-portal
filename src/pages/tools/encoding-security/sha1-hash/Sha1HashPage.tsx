// SHA-1 Hash page (TOOL-encoding_security.sha1_hash — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SECOND tool in the `hash-generator` runner family — first ship to
// amortize against the runner chunk md5_hash opened. Structurally a near
// clone of Md5HashPage: same Textarea + format Select + Compute → output
// `<pre>` shape. The two interesting deltas vs MD5 are
//
//   (a) the underlying handler is async (Web Crypto `crypto.subtle.digest`
//       does the heavy lifting — see `hash-generator.ts:298`), but the
//       runner's `run()` is already `Promise<...>` so the page-level code
//       path is unchanged from MD5; and
//
//   (b) the cryptographic-weakness Alert tells a different story than
//       MD5's. SHA-1 is broken for *collision resistance* (SHAttered
//       2017) but pre-image / second-pre-image still hold — so legacy
//       integrity checks against trusted sources are sometimes still ok,
//       while password hashing / signature verification on untrusted
//       inputs is not. The wording reflects that distinction so users
//       don't conclude SHA-1 is exactly the same threat profile as MD5.
//
// Runner contract pins (`src/lib/runners/hash-generator.ts:298` sha1Hash)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `text: string`. `requireString()` throws
//      `ValidationError` only when the value is NOT a string — empty
//      string `''` is VALID and yields the well-known empty-input SHA-1
//      `da39a3ee5e6b4b0d3255bfef95601890afd80709`. The page therefore
//      allows Compute with an empty textarea (matches MD5 page behavior).
//   2. Optional input `format: 'hex' | 'base64'`. Defaults to `'hex'`.
//      `normalizeFormat` lowercases + accepts `'b64'` alias; we expose
//      only `'hex'` / `'base64'` from the Select.
//   3. Output shape `{ hash, algorithm, format, input_byte_length }`.
//      `algorithm` is the literal string `'SHA-1'` (with the dash, per
//      Web Crypto naming) — NOT `'SHA1'`. The page never compares against
//      `algorithm` so the string is only relevant to tests + telemetry.
//   4. `input_byte_length` is the TextEncoder byte count. The page reads
//      `hash` defensively (defaults to '') and re-derives byte count via
//      `TextEncoder` for chip display, identical to MD5.
//
// Load-bearing design decisions (deltas from MD5HashPage)
// ─────────────────────────────────────────────────────────────────────────
//   1. **Weakness warning copy** — calls out collision-resistance break
//      (SHAttered 2017) but keeps the message proportional: "use only for
//      legacy checksums you must produce or verify; new work should use
//      SHA-256 or stronger." Distinct from MD5's broader "broken for
//      everything" framing.
//   2. **Output `<pre>` width** — SHA-1 hex is 40 chars (vs MD5's 32).
//      Still fits on one line at the default card width without wrapping
//      on desktop (and `break-all` keeps it inside the card on narrow
//      mobile). No width changes needed.
//   3. **Hash icon retained** — same `lucide-react/Hash` as MD5. Family
//      identity (md5/sha1/sha256/sha512 all share the icon) wins over
//      novelty.
//   4. **`plan_gate='free'` default → no `<PermissionGuard>` wrap.**
//      SHA-1 has no plan-gating in the inventory.
//
// Out of scope (identical to MD5HashPage)
// ─────────────────────────────────────────────────────────────────────────
//   - File upload (hash a binary file) — Batch 04 file-input PRD.
//   - HMAC variant — `encoding_security.hmac_generator` lives in
//     `encoding_security-runner.ts`.
//   - Compare-against-expected ("does this hash match?") — separate tool.
//   - Auto-run on input change.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.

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

export interface Sha1HashPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Sha1HashPage({ category, tool }: Sha1HashPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Sha1HashBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function Sha1HashBody({ toolFullSlug }: BodyProps) {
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
      toolId: 'encoding_security.sha1_hash',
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
      <Alert data-testid="sha1-hash-weak-warning">
        <ShieldAlert className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>{t('sha1_hash.weak_warning_title')}</AlertTitle>
        <AlertDescription>{t('sha1_hash.weak_warning_description')}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sha1-hash-input">{t('sha1_hash.text_label')}</Label>
            <Textarea
              id="sha1-hash-input"
              data-testid="sha1-hash-input"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('sha1_hash.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('sha1_hash.text_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sha1-hash-format">{t('sha1_hash.format_label')}</Label>
              <Select
                value={format}
                onValueChange={(v) => setFormat(v as HashFormat)}
              >
                <SelectTrigger id="sha1-hash-format" data-testid="sha1-hash-format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FORMAT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`sha1_hash.format_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('sha1_hash.format_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="sha1-hash-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Hash className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('sha1_hash.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sha1-hash-error">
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
                data-testid="sha1-hash-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.hash}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="sha1-hash-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.inputBytes !== null ? (
                    <span data-testid="sha1-hash-bytes">
                      {t('sha1_hash.bytes', { bytes: state.inputBytes })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="sha1-hash-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="sha1-hash-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
