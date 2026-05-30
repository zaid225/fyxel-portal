// UUID v4 Generator page (TOOL-encoding_security.uuid_v4_generator — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The FIRST generator-shape (zero-input → output) UI shipped in the
// catalog. It pairs the `random-data` runner's `uuid_v4_generator`
// handler with a count input + Generate button, and renders the
// resulting UUIDs as a newline-joined block with Copy + chip metadata.
//
// Establishes the UX shape that the rest of the random-data + hash
// generator family (password_generator, md5_hash / sha1_hash /
// sha256_hash / sha512_hash, color.random_color, generators.random_number,
// generators.random_emoji) will reuse. The "input is just N" pattern is
// distinct enough from the encode/decode shape that the html_entities /
// base64 / url-encoding pages don't share much structure beyond the
// Card + ToolPageShell scaffolding — hence shaping the convention here
// up front instead of retrofitting later.
//
// Runner contract pins (`src/lib/runners/random-data.ts:183`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Input shape `{ count: number }`. The runner CLAMPS internally:
//      `Math.max(1, Math.min(1000, Math.floor(asNumber(count, 1))))`. Any
//      garbage (NaN, negative, fractional, > 1000) is silently coerced
//      rather than rejected. The UI also clamps so we don't display
//      illegal values in the input field, but the runner is the source
//      of truth so the test pins both surfaces.
//   2. Output shape branches on count:
//        - `count === 1` → `{ uuid: string, uuids: [string], count: 1 }`
//        - `count > 1`   → `{ uuids: string[], count: N }` (no `uuid`)
//      The page reads `uuids` always — it's present in both branches and
//      the singular `uuid` field is a convenience for programmatic
//      callers, not for rendering. `readUuids()` defensively coerces
//      wrong-typed values.
//   3. RFC 4122 v4 compliance: each UUID matches
//      `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`.
//      Verified in the runner unit test — this page DOES NOT re-verify
//      cryptographic compliance, only the wire shape and the page-level
//      UX (count + render + copy + chip counts).
//   4. `crypto.randomUUID()` is preferred; `Math.random` fallback exists
//      for test environments without WebCrypto. The smoke test doesn't
//      assert which path was taken — both produce contract-compliant
//      output.
//
// Load-bearing design decisions
// ─────────────────────────────────────────────────────────────────────────
//   1. **Single Card layout matches encode/decode siblings structurally,
//      but the input is `<Input type="number">`, not a `<Textarea>`.**
//      Generator-shape tools take a small numeric config, not a free-text
//      payload — using a textarea here would invite confusion about
//      whether the textarea content matters (it doesn't).
//   2. **`Fingerprint` icon (lucide-react)** — distinctive vs the
//      `Code`/`Lock`/`Link2` pairs already used by the encode/decode
//      tools. The encoding_security category icon (Lock) sits on the
//      header; using `Fingerprint` on the Generate button conveys
//      "produce an identifier" without colliding visually with the
//      header.
//   3. **One `<pre>` showing all UUIDs joined by `\n`, not a `<ul>` /
//      `<table>`.** Reasons: (a) bulk-mode users typically copy the whole
//      block into their tool of choice, so the canonical wire form is
//      newline-joined; (b) the Copy button copies that same string,
//      matching what the user sees; (c) `pre` + `font-mono` keeps the
//      UUID character spacing aligned for scanning.
//   4. **Length chip = "{n} UUIDs", duration chip = "{ms}ms".** The same
//      chip-pair as the encode/decode pages; only the unit label
//      differs (UUIDs vs characters vs bytes).
//   5. **MAX_COUNT = 1000 mirrors the runner cap.** UI clamps so the
//      number input never visually shows an illegal value. The smoke
//      test pins this — if the runner cap moves the UI cap must move
//      with it.
//   6. **Default count = 1** matches `TOOLS_INVENTORY.json#tools[?
//      tool_id=='encoding_security.uuid_v4_generator'].inputs[0].default`
//      byte-for-byte.
//   7. **Auto-run on mount = NO.** Even though this tool would tolerate
//      auto-run trivially (no destructive side effects), all 19 prior
//      ships use manual Run buttons and we preserve consistency. The
//      output card placeholder ("Run the tool to see the output here.")
//      is the canonical empty state.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Count `<Input type="number">` with min=1, max=1000, default=1.
//   - Generate button → dispatches to `random-data` runner via direct
//     module import (chunk-amortization pattern — opens the random-data
//     chunk for the rest of the random-data family).
//   - Output card: newline-joined UUIDs in a `<pre>`, Copy button, count
//     chip ("{n} UUIDs"), duration chip.
//   - Destructive Alert on `ok: false` (defensive — the runner's
//     internal clamp means VALIDATION_FAILED is structurally impossible
//     from this UI today, but the branch exists for forward compat).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Other UUID versions (v1, v3, v5, v7) — distinct inventory entries
//     would be added if/when product wants them; v4 is the canonical
//     "random ID" shape per the inventory.
//   - "Uppercase" toggle — UUIDs are lowercase by RFC 4122 §3 and the
//     crypto.randomUUID spec; a user wanting uppercase can transform on
//     their side. Out-of-scope to add a toggle that diverges from the
//     standard wire form.
//   - "Without hyphens" toggle — same rationale as uppercase.
//   - Draft / history / favorites / share / embed / bulk action bar —
//     Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Fingerprint } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory `inputs[0].default = 1` — keep aligned. */
const DEFAULT_COUNT = 1;
/** Runner hard ceiling (random-data.ts:184 — `Math.min(1000, …)`). */
const MAX_COUNT = 1000;
const MIN_COUNT = 1;

export interface UuidV4GeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function UuidV4GeneratorPage({
  category,
  tool,
}: UuidV4GeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UuidV4GeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  uuids: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  uuids: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

// Defensive reader — runner contract says `uuids` is always a string[]
// (present in both count===1 and count>1 branches), but a wrong-typed
// value must not crash the page. Returns an empty array if missing.
function readUuids(outputs: unknown): string[] {
  if (!outputs || typeof outputs !== 'object') return [];
  const v = (outputs as Record<string, unknown>).uuids;
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (typeof item === 'string') out.push(item);
  }
  return out;
}

function UuidV4GeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState<number>(DEFAULT_COUNT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      uuids: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await randomDataRunner.run({
      toolId: 'encoding_security.uuid_v4_generator',
      toolSlug: toolFullSlug,
      inputs: { count },
    });

    if (result.ok) {
      setState({
        status: 'success',
        uuids: readUuids(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        uuids: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (!state.uuids || state.uuids.length === 0) return;
    try {
      await navigator.clipboard.writeText(state.uuids.join('\n'));
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  function handleCountChange(raw: string) {
    if (raw === '') {
      setCount(MIN_COUNT);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    const clamped = Math.max(MIN_COUNT, Math.min(MAX_COUNT, Math.floor(n)));
    setCount(clamped);
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const hasOutput =
    state.status === 'success' && state.uuids !== null && state.uuids.length > 0;
  const joined = hasOutput ? state.uuids!.join('\n') : '';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="uuid-v4-count">
                {t('uuid_v4_generator.count_label')}
              </Label>
              <Input
                id="uuid-v4-count"
                data-testid="uuid-v4-count"
                type="number"
                inputMode="numeric"
                min={MIN_COUNT}
                max={MAX_COUNT}
                value={count}
                onChange={(e) => handleCountChange(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t('uuid_v4_generator.count_help', {
                  min: MIN_COUNT,
                  max: MAX_COUNT,
                })}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="uuid-v4-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              {isRunning
                ? t('shell.running_cta')
                : t('uuid_v4_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="uuid-v4-error">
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
                data-testid="uuid-v4-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {joined}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="uuid-v4-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span data-testid="uuid-v4-count-chip">
                    {t('uuid_v4_generator.count_chip', {
                      count: state.uuids!.length,
                    })}
                  </span>
                  {state.durationMs !== null ? (
                    <span data-testid="uuid-v4-duration">
                      {t('shell.duration_ms', {
                        ms: Math.round(state.durationMs),
                      })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="uuid-v4-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
