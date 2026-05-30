// Color Converter page (TOOL-color.color_converter — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST consumer of the `color-converter-runner` shared chunk. The runner
// already ships ALL 14 color-category tools live (see
// `src/lib/runners/color-converter-runner.ts`), so this ship pays the
// family's first-time UI cost; subsequent color-* tool pages (palette /
// shade / mixer / contrast_checker / picker / rgb_to_hex / hex_to_rgb /
// hsl_to_hex / hex_to_hsl / random_color / tailwind_color_picker /
// font_pair_finder / color_blindness_sim) inherit the same lazy chunk and
// only ship their own page module + locale block.
//
// Runner contract pins (`src/lib/runners/color-converter-runner.ts:430`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `color: string` (non-empty). Accepts hex (3/4/6/8
//      digit, with or without `#`), `rgb()` / `rgba()` / `hsl()` /
//      `hsla()` / `hsv()` / `hsva()`, and a small named-color subset
//      (red/blue/green/black/white/…/orange/pink/brown/transparent).
//      Empty / missing → `VALIDATION_FAILED`; unparseable → also
//      `VALIDATION_FAILED` (wrapped by the runner dispatcher).
//   2. Output is the canonical `describeColor()` block:
//        - `hex`, `hex_upper`
//        - `rgb` (CSS function form), `rgb_object` (`{r,g,b,a}`)
//        - `hsl` (CSS function form), `hsl_object` (`{h,s,l,a}`)
//        - `hsv` (CSS function form), `hsv_object` (`{h,s,v,a}`)
//        - `cmyk_object` (`{c,m,y,k}`)
//        - `oklch` (CSS function form)
//        - `luminance` (WCAG 2.1 relative luminance, 0–1)
//   3. No second input — the page is a pure "1 string in → 1 multi-format
//      block out" experience.
//
// What the body owns
// ─────────────────────────────────────────────────────────────────────────
//   - `<Input>` for the color string + Convert button.
//   - Swatch preview (square block painted in the hex value — uses inline
//     style for the swatch only; everything else uses Tailwind tokens).
//   - One <Card> per format (HEX / RGB / HSL / HSV / OKLCH / CMYK /
//     Luminance) with a Copy button next to each value.
//   - Inline error block for VALIDATION_FAILED + HANDLER_THREW.
//   - Duration chip at the bottom.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ColorPicker } from '@/components/ui/color-picker';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ColorConverterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function ColorConverterPage({ category, tool }: ColorConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ColorConverterBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface ColorResult {
  hex: string;
  hexUpper: string;
  rgb: string;
  hsl: string;
  hsv: string;
  oklch: string;
  cmyk: string;
  luminance: number;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  result: ColorResult | null;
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

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function readCmyk(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).cmyk_object;
  if (!v || typeof v !== 'object') return '';
  const cmyk = v as Record<string, unknown>;
  const c = typeof cmyk.c === 'number' ? cmyk.c : null;
  const m = typeof cmyk.m === 'number' ? cmyk.m : null;
  const y = typeof cmyk.y === 'number' ? cmyk.y : null;
  const k = typeof cmyk.k === 'number' ? cmyk.k : null;
  if (c === null || m === null || y === null || k === null) return '';
  return `cmyk(${c}%, ${m}%, ${y}%, ${k}%)`;
}

function toResult(outputs: unknown): ColorResult | null {
  const hex = readString(outputs, 'hex');
  if (!hex) return null;
  const luminance = readNumber(outputs, 'luminance');
  return {
    hex,
    hexUpper: readString(outputs, 'hex_upper'),
    rgb: readString(outputs, 'rgb'),
    hsl: readString(outputs, 'hsl'),
    hsv: readString(outputs, 'hsv'),
    oklch: readString(outputs, 'oklch'),
    cmyk: readCmyk(outputs),
    luminance: luminance ?? 0,
  };
}

function ColorConverterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color, setColor] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const runResult = await colorConverterRunner.run({
      toolId: 'color.color_converter',
      toolSlug: toolFullSlug,
      inputs: { color },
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

  async function handleCopy(value: string) {
    if (!value) return;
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
      : t('shell.error_unknown');

  const hasResult = state.status === 'success' && state.result !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="color-converter-input">
              {t('color_converter.color_label')}
            </Label>
            <div className="flex items-center gap-2">
              <ColorPicker
                value={color || '#3b82f6'}
                onChange={setColor}
                ariaLabel={t('color_converter.color_label')}
                data-testid="color-converter-picker"
              />
              <Input
                id="color-converter-input"
                data-testid="color-converter-input"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder={t('color_converter.color_placeholder')}
                spellCheck={false}
                className="font-mono"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {t('color_converter.color_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="color-converter-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('color_converter.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-converter-error">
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
            <ResultGrid result={state.result} onCopy={handleCopy} />
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="color-converter-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}

          {state.durationMs !== null && hasResult ? (
            <div className="flex justify-end">
              <span
                className="text-xs text-muted-foreground"
                data-testid="color-converter-duration"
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

interface ResultGridProps {
  result: ColorResult;
  onCopy: (value: string) => void;
}

function ResultGrid({ result, onCopy }: ResultGridProps) {
  const { t } = useTranslation('tools');

  const rows: Array<{ key: string; label: string; value: string; testId: string }> = [
    {
      key: 'hex',
      label: t('color_converter.formats.hex'),
      value: result.hex,
      testId: 'color-converter-hex',
    },
    {
      key: 'hex_upper',
      label: t('color_converter.formats.hex_upper'),
      value: result.hexUpper,
      testId: 'color-converter-hex-upper',
    },
    {
      key: 'rgb',
      label: t('color_converter.formats.rgb'),
      value: result.rgb,
      testId: 'color-converter-rgb',
    },
    {
      key: 'hsl',
      label: t('color_converter.formats.hsl'),
      value: result.hsl,
      testId: 'color-converter-hsl',
    },
    {
      key: 'hsv',
      label: t('color_converter.formats.hsv'),
      value: result.hsv,
      testId: 'color-converter-hsv',
    },
    {
      key: 'oklch',
      label: t('color_converter.formats.oklch'),
      value: result.oklch,
      testId: 'color-converter-oklch',
    },
    {
      key: 'cmyk',
      label: t('color_converter.formats.cmyk'),
      value: result.cmyk,
      testId: 'color-converter-cmyk',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <div
          data-testid="color-converter-swatch"
          aria-label={t('color_converter.swatch_aria', { color: result.hex })}
          className="h-20 w-20 rounded-md border border-border shadow-sm"
          style={{ backgroundColor: result.hex }}
        />
        <div className="space-y-1">
          <p className="text-sm font-medium">{result.hex}</p>
          <p
            className="text-xs text-muted-foreground"
            data-testid="color-converter-luminance"
          >
            {t('color_converter.luminance', { value: result.luminance.toFixed(4) })}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.key}
            className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {row.label}
              </p>
              <p
                className="truncate font-mono text-sm"
                data-testid={row.testId}
                title={row.value}
              >
                {row.value}
              </p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onCopy(row.value)}
              data-testid={`${row.testId}-copy`}
              aria-label={t('color_converter.copy_aria', { format: row.label })}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
