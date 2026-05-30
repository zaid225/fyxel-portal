// Contrast Checker page (TOOL-color.contrast_checker — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SECOND consumer of the `color-converter-runner` shared chunk (the first
// was ColorConverterPage shipped 2026-05-30). This ship is the trigger
// for Rollup to extract the runner into its own chunk: ColorConverter
// previously inlined the runner at ~24 kB, and this page would inline a
// fresh copy if we didn't share. With two consumers the bundler hoists
// the runner into a shared `color-converter-runner-*.js` and both pages
// drop to ~5 kB each (same amortization story as code-formatter's
// CssBeautifyPage → HtmlBeautifyPage transition).
//
// Runner contract pins (`src/lib/runners/color-converter-runner.ts:530`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required inputs: `foreground: string` AND `background: string`
//      (both non-empty). Both colors flow through `parseColor()` which
//      accepts hex (3/4/6/8 digit, with/without `#`), `rgb()` / `rgba()`
//      / `hsl()` / `hsla()` / `hsv()` / `hsva()`, and the curated CSS
//      named-color subset (~22 names — `tomato`/`coral`/`crimson` are
//      NOT in the subset).
//   2. Missing input → `VALIDATION_FAILED`. Unparseable input also
//      surfaces as `VALIDATION_FAILED` (NOT `HANDLER_THREW` — `parseColor`
//      raises `ValidationError`).
//   3. Output shape:
//        - `ratio` — WCAG 2.1 contrast ratio (1.0–21.0), rounded to 2dp
//        - `foreground`, `background` — normalised lowercase hex strings
//        - `wcag_aa_normal` — ratio ≥ 4.5  (AA, normal text)
//        - `wcag_aa_large`  — ratio ≥ 3    (AA, large text 14pt bold / 18pt)
//        - `wcag_aaa_normal` — ratio ≥ 7   (AAA, normal text)
//        - `wcag_aaa_large`  — ratio ≥ 4.5 (AAA, large text)
//        - `wcag_ui`        — ratio ≥ 3    (WCAG 2.1 §1.4.11 non-text UI)
//   4. Ratio is symmetric — swapping foreground/background does NOT
//      change the ratio (the underlying `contrastRatio()` does the
//      brighter/darker ordering internally).
//
// What the body owns
// ─────────────────────────────────────────────────────────────────────────
//   - Two `<Input>` fields (foreground / background) + Check button + Swap
//     button (instant client-side foreground↔background swap).
//   - Live preview panel: the chosen foreground text rendered on the
//     chosen background. Two text sizes inside (normal + large) so users
//     can visually confirm what AA-normal vs AA-large is gating.
//   - Big ratio chip — e.g. `4.52 : 1` — plus per-tier pass/fail badges
//     (AA normal / AA large / AAA normal / AAA large / UI components).
//   - Error alert for VALIDATION_FAILED / unknown error.
//   - Duration chip.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Check, Sparkles, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ColorPicker } from '@/components/ui/color-picker';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ContrastCheckerPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function ContrastCheckerPage({ category, tool }: ContrastCheckerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ContrastCheckerBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface ContrastResult {
  ratio: number;
  foreground: string;
  background: string;
  wcagAaNormal: boolean;
  wcagAaLarge: boolean;
  wcagAaaNormal: boolean;
  wcagAaaLarge: boolean;
  wcagUi: boolean;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  result: ContrastResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  result: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : '';
}

function readNumber(outputs: unknown, key: string): number {
  if (!outputs || typeof outputs !== 'object') return 0;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function readBool(outputs: unknown, key: string): boolean {
  if (!outputs || typeof outputs !== 'object') return false;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'boolean' ? v : false;
}

function toResult(outputs: unknown): ContrastResult | null {
  const ratio = readNumber(outputs, 'ratio');
  if (ratio <= 0) return null;
  return {
    ratio,
    foreground: readString(outputs, 'foreground'),
    background: readString(outputs, 'background'),
    wcagAaNormal: readBool(outputs, 'wcag_aa_normal'),
    wcagAaLarge: readBool(outputs, 'wcag_aa_large'),
    wcagAaaNormal: readBool(outputs, 'wcag_aaa_normal'),
    wcagAaaLarge: readBool(outputs, 'wcag_aaa_large'),
    wcagUi: readBool(outputs, 'wcag_ui'),
  };
}

function ContrastCheckerBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [foreground, setForeground] = useState('#111111');
  const [background, setBackground] = useState('#ffffff');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const runResult = await colorConverterRunner.run({
      toolId: 'color.contrast_checker',
      toolSlug: toolFullSlug,
      inputs: { foreground, background },
    });

    if (runResult.ok) {
      setState({
        status: 'success',
        result: toResult(runResult.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: runResult.durationMs,
      });
    } else {
      setState({
        status: 'error',
        result: null,
        errorCode: runResult.errorCode,
        errorMessage: runResult.errorMessage,
        durationMs: runResult.durationMs,
      });
    }
  }

  function handleSwap() {
    setForeground(background);
    setBackground(foreground);
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');

  const hasResult = state.status === 'success' && state.result !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="contrast-checker-foreground">
                {t('contrast_checker.foreground_label')}
              </Label>
              <div className="flex items-center gap-2">
                <ColorPicker
                  value={foreground}
                  onChange={setForeground}
                  ariaLabel={t('contrast_checker.foreground_label')}
                  data-testid="contrast-checker-foreground-picker"
                />
                <Input
                  id="contrast-checker-foreground"
                  data-testid="contrast-checker-foreground"
                  value={foreground}
                  onChange={(e) => setForeground(e.target.value)}
                  placeholder={t('contrast_checker.foreground_placeholder')}
                  spellCheck={false}
                  className="font-mono"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="contrast-checker-background">
                {t('contrast_checker.background_label')}
              </Label>
              <div className="flex items-center gap-2">
                <ColorPicker
                  value={background}
                  onChange={setBackground}
                  ariaLabel={t('contrast_checker.background_label')}
                  data-testid="contrast-checker-background-picker"
                />
                <Input
                  id="contrast-checker-background"
                  data-testid="contrast-checker-background"
                  value={background}
                  onChange={(e) => setBackground(e.target.value)}
                  placeholder={t('contrast_checker.background_placeholder')}
                  spellCheck={false}
                  className="font-mono"
                />
              </div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('contrast_checker.color_help')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="contrast-checker-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('contrast_checker.run_cta')}
            </Button>
            <Button
              data-testid="contrast-checker-swap"
              type="button"
              variant="outline"
              size="lg"
              onClick={handleSwap}
              disabled={isRunning}
              className="gap-2"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              {t('contrast_checker.swap_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="contrast-checker-error">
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
        <CardContent className="space-y-4">
          {hasResult && state.result !== null ? (
            <ResultPanel result={state.result} />
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="contrast-checker-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}

          {state.durationMs !== null && hasResult ? (
            <div className="flex justify-end">
              <span
                className="text-xs text-muted-foreground"
                data-testid="contrast-checker-duration"
              >
                {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
              </span>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

interface ResultPanelProps {
  result: ContrastResult;
}

function ResultPanel({ result }: ResultPanelProps) {
  const { t } = useTranslation('tools');
  const ratioLabel = useMemo(
    () => `${result.ratio.toFixed(2)} : 1`,
    [result.ratio],
  );

  const tiers: Array<{ key: string; label: string; pass: boolean; testId: string }> = [
    {
      key: 'aa_normal',
      label: t('contrast_checker.tiers.aa_normal'),
      pass: result.wcagAaNormal,
      testId: 'contrast-checker-aa-normal',
    },
    {
      key: 'aa_large',
      label: t('contrast_checker.tiers.aa_large'),
      pass: result.wcagAaLarge,
      testId: 'contrast-checker-aa-large',
    },
    {
      key: 'aaa_normal',
      label: t('contrast_checker.tiers.aaa_normal'),
      pass: result.wcagAaaNormal,
      testId: 'contrast-checker-aaa-normal',
    },
    {
      key: 'aaa_large',
      label: t('contrast_checker.tiers.aaa_large'),
      pass: result.wcagAaaLarge,
      testId: 'contrast-checker-aaa-large',
    },
    {
      key: 'ui',
      label: t('contrast_checker.tiers.ui'),
      pass: result.wcagUi,
      testId: 'contrast-checker-ui',
    },
  ];

  return (
    <div className="space-y-4">
      <div
        data-testid="contrast-checker-preview"
        className="rounded-md border border-border p-6 shadow-sm"
        style={{ backgroundColor: result.background, color: result.foreground }}
        aria-label={t('contrast_checker.preview_aria', {
          foreground: result.foreground,
          background: result.background,
        })}
      >
        <p className="text-xl font-semibold">
          {t('contrast_checker.preview_large')}
        </p>
        <p className="text-sm">
          {t('contrast_checker.preview_normal')}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-muted/30 px-4 py-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {t('contrast_checker.ratio_label')}
          </p>
          <p
            className="font-mono text-2xl font-semibold"
            data-testid="contrast-checker-ratio"
          >
            {ratioLabel}
          </p>
        </div>
        <div className="text-right text-xs text-muted-foreground">
          <p data-testid="contrast-checker-fg-hex">
            {t('contrast_checker.foreground_hex', { hex: result.foreground })}
          </p>
          <p data-testid="contrast-checker-bg-hex">
            {t('contrast_checker.background_hex', { hex: result.background })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {tiers.map((tier) => (
          <div
            key={tier.key}
            data-testid={tier.testId}
            data-pass={tier.pass ? 'true' : 'false'}
            className={
              tier.pass
                ? 'flex items-center justify-between gap-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm dark:border-emerald-400/40 dark:bg-emerald-400/10'
                : 'flex items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm'
            }
          >
            <span className="font-medium">{tier.label}</span>
            <span
              data-testid={`${tier.testId}-badge`}
              className={
                tier.pass
                  ? 'inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300'
                  : 'inline-flex items-center gap-1 text-destructive'
              }
            >
              {tier.pass ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('contrast_checker.pass')}
                </>
              ) : (
                <>
                  <X className="h-4 w-4" aria-hidden="true" />
                  {t('contrast_checker.fail')}
                </>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
