// CSS Box Shadow Generator page (TOOL-css.box_shadow_generator — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SECOND consumer of the `css-runner` shared chunk. Per the prior ship
// (TOOL-css.gradient_generator, 2026-05-30), this iteration triggers
// Rollup to hoist `css-runner` into its own shared chunk — the prior
// page's chunk is expected to drop from ~30 kB to ~5 kB, and this page
// pays only its own UI cost on top. Same amortisation story already
// proven by color-converter-runner (color_converter → contrast_checker)
// and code-formatter (CssBeautifyPage → HtmlBeautifyPage).
//
// Runner contract pins (`src/lib/runners/css-runner.ts:308`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Input `shadows` is an array of `{ x?, y?, blur?, spread?, color?,
//      inset? }` objects. Empty array → `VALIDATION_FAILED`. Each shadow
//      object's color is validated by the runner's `validColor()` (hex,
//      rgb/rgba, hsl/hsla, hsv/hsva, or a small CSS named-color subset).
//   2. Per-layer defaults: `x=0, y=4, blur=8, spread=0,
//      color='rgba(0, 0, 0, 0.25)', inset=false`. `blur` is clamped to
//      `>= 0`; everything else is a free float (numbers are rounded to
//      2dp on output).
//   3. The runner ALSO accepts a single-shadow shorthand where the
//      top-level inputs ARE the shadow fields (`{ x, y, blur, ... }`
//      without a `shadows` array). The page does NOT use this shorthand
//      — it always sends the array form so the multi-layer UX, the
//      stop-list bounds, and the `layer_count` output read remain
//      uniform. The single-shadow contract is covered by the runner
//      module's own __tests__/css-runner.test.ts; this page's tests pin
//      only the array form.
//   4. Output `{ css, value, layer_count }` — `css` is the full
//      `box-shadow: ...;` declaration, `value` is just the comma-joined
//      shadow values (handy for Tailwind / inline use), `layer_count`
//      is the number of stacked layers.
//
// What the body owns
// ─────────────────────────────────────────────────────────────────────────
//   - Dynamic 1–8 shadow-layer list. Each row exposes:
//       x / y / blur / spread number inputs (px)
//       color string input
//       Inset checkbox (Radix-based shadcn primitive)
//       Remove button (disabled at the MIN_LAYERS floor)
//   - Add Layer button (disabled at the MAX_LAYERS ceiling).
//   - Generate button → dispatches to `cssRunner`.
//   - Output card with a live 160×96 preview tile that paints the
//     generated `box-shadow` via `style={{ boxShadow: state.value }}`,
//     the full `box-shadow: ...;` CSS, Copy button, layer_count chip,
//     and a duration chip.
//   - Inline error block for VALIDATION_FAILED + HANDLER_THREW.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ColorPicker } from '@/components/ui/color-picker';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MIN_LAYERS = 1;
const MAX_LAYERS = 8;

interface LayerRow {
  /** Stable React key — independent of array index so removing rows
   * above doesn't re-mount lower ones (preserves focus on the edited
   * input + checkbox state). */
  key: string;
  x: string;
  y: string;
  blur: string;
  spread: string;
  color: string;
  inset: boolean;
}

function makeKey(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `layer_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_LAYERS: LayerRow[] = [
  {
    key: 'seed_a',
    x: '0',
    y: '4',
    blur: '8',
    spread: '0',
    color: 'rgba(0, 0, 0, 0.25)',
    inset: false,
  },
];

export interface BoxShadowGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function BoxShadowGeneratorPage({
  category,
  tool,
}: BoxShadowGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <BoxShadowGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  css: string | null;
  value: string | null;
  layerCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  css: null,
  value: null,
  layerCount: null,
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

/** Convert the editable rows into the runner's `shadows` input shape.
 *  - Trims color strings (the runner's color matcher is strict on
 *    whitespace; we don't want trailing-space false negatives).
 *  - Parses numeric fields with `Number(...)` and falls back to the
 *    runner's per-field default when the string is empty / unparseable.
 *    The runner's `asNumber` does the same internally — passing the
 *    string through lets the runner's defaults remain the single source
 *    of truth (no per-field default duplication on the page).
 */
function buildShadowsInput(rows: LayerRow[]): Array<Record<string, unknown>> {
  return rows.map((row) => {
    const layer: Record<string, unknown> = {
      x: row.x.trim(),
      y: row.y.trim(),
      blur: row.blur.trim(),
      spread: row.spread.trim(),
      color: row.color.trim(),
      inset: row.inset,
    };
    return layer;
  });
}

function BoxShadowGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [layers, setLayers] = useState<LayerRow[]>(DEFAULT_LAYERS);
  const [state, setState] = useState<RunState>(INITIAL);

  function updateLayer(key: string, patch: Partial<Omit<LayerRow, 'key'>>) {
    setLayers((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function addLayer() {
    if (layers.length >= MAX_LAYERS) return;
    setLayers((prev) => [
      ...prev,
      {
        key: makeKey(),
        x: '0',
        y: '8',
        blur: '16',
        spread: '0',
        color: 'rgba(0, 0, 0, 0.15)',
        inset: false,
      },
    ]);
  }

  function removeLayer(key: string) {
    if (layers.length <= MIN_LAYERS) return;
    setLayers((prev) => prev.filter((l) => l.key !== key));
  }

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const inputs: Record<string, unknown> = {
      shadows: buildShadowsInput(layers),
    };

    const result = await cssRunner.run({
      toolId: 'css.box_shadow_generator',
      toolSlug: toolFullSlug,
      inputs,
    });

    if (result.ok) {
      setState({
        status: 'success',
        css: readString(result.outputs, 'css'),
        value: readString(result.outputs, 'value'),
        layerCount: readNumber(result.outputs, 'layer_count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        css: null,
        value: null,
        layerCount: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (!state.css) return;
    try {
      await navigator.clipboard.writeText(state.css);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const canAddLayer = layers.length < MAX_LAYERS;
  const canRemoveLayer = layers.length > MIN_LAYERS;

  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>{t('box_shadow_generator.layers_label')}</Label>
              <span className="text-xs text-muted-foreground">
                {t('box_shadow_generator.layers_counter', {
                  count: layers.length,
                  max: MAX_LAYERS,
                })}
              </span>
            </div>

            <div className="space-y-4" data-testid="box-shadow-generator-layers">
              {layers.map((row, idx) => (
                <div
                  key={row.key}
                  className="space-y-3 rounded-md border border-border bg-card/40 p-4"
                  data-testid={`box-shadow-generator-layer-row-${idx}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">
                      {t('box_shadow_generator.layer_heading', { index: idx + 1 })}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeLayer(row.key)}
                      disabled={!canRemoveLayer}
                      aria-label={t('box_shadow_generator.layer_remove_aria', {
                        index: idx + 1,
                      })}
                      data-testid={`box-shadow-generator-layer-remove-${idx}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`box-shadow-generator-x-${idx}`}
                        className="text-xs text-muted-foreground"
                      >
                        {t('box_shadow_generator.x_label')}
                      </Label>
                      <Input
                        id={`box-shadow-generator-x-${idx}`}
                        data-testid={`box-shadow-generator-x-${idx}`}
                        type="number"
                        inputMode="numeric"
                        value={row.x}
                        onChange={(e) => updateLayer(row.key, { x: e.target.value })}
                        step={1}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`box-shadow-generator-y-${idx}`}
                        className="text-xs text-muted-foreground"
                      >
                        {t('box_shadow_generator.y_label')}
                      </Label>
                      <Input
                        id={`box-shadow-generator-y-${idx}`}
                        data-testid={`box-shadow-generator-y-${idx}`}
                        type="number"
                        inputMode="numeric"
                        value={row.y}
                        onChange={(e) => updateLayer(row.key, { y: e.target.value })}
                        step={1}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`box-shadow-generator-blur-${idx}`}
                        className="text-xs text-muted-foreground"
                      >
                        {t('box_shadow_generator.blur_label')}
                      </Label>
                      <Input
                        id={`box-shadow-generator-blur-${idx}`}
                        data-testid={`box-shadow-generator-blur-${idx}`}
                        type="number"
                        inputMode="numeric"
                        value={row.blur}
                        onChange={(e) =>
                          updateLayer(row.key, { blur: e.target.value })
                        }
                        min={0}
                        step={1}
                        className="font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label
                        htmlFor={`box-shadow-generator-spread-${idx}`}
                        className="text-xs text-muted-foreground"
                      >
                        {t('box_shadow_generator.spread_label')}
                      </Label>
                      <Input
                        id={`box-shadow-generator-spread-${idx}`}
                        data-testid={`box-shadow-generator-spread-${idx}`}
                        type="number"
                        inputMode="numeric"
                        value={row.spread}
                        onChange={(e) =>
                          updateLayer(row.key, { spread: e.target.value })
                        }
                        step={1}
                        className="font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-[auto_1fr] items-center gap-3">
                    <ColorPicker
                      value={row.color || '#000000'}
                      onChange={(next) => updateLayer(row.key, { color: next })}
                      ariaLabel={t('box_shadow_generator.color_aria', {
                        index: idx + 1,
                      })}
                      data-testid={`box-shadow-generator-color-swatch-${idx}`}
                      alpha
                    />
                    <Input
                      aria-label={t('box_shadow_generator.color_aria', {
                        index: idx + 1,
                      })}
                      data-testid={`box-shadow-generator-color-${idx}`}
                      value={row.color}
                      onChange={(e) => updateLayer(row.key, { color: e.target.value })}
                      placeholder={t('box_shadow_generator.color_placeholder')}
                      spellCheck={false}
                      className="font-mono"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={`box-shadow-generator-inset-${idx}`}
                      data-testid={`box-shadow-generator-inset-${idx}`}
                      checked={row.inset}
                      onCheckedChange={(checked) =>
                        updateLayer(row.key, { inset: checked === true })
                      }
                    />
                    <Label
                      htmlFor={`box-shadow-generator-inset-${idx}`}
                      className="cursor-pointer text-sm font-normal"
                    >
                      {t('box_shadow_generator.inset_label')}
                    </Label>
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addLayer}
              disabled={!canAddLayer}
              data-testid="box-shadow-generator-add-layer"
              className="gap-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('box_shadow_generator.add_layer_cta')}
            </Button>
          </div>

          <div>
            <Button
              data-testid="box-shadow-generator-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Box className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('box_shadow_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="box-shadow-generator-error">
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
          {state.status === 'success' && state.value && state.css ? (
            <>
              <div className="flex items-center justify-center rounded-md border border-border bg-muted/30 px-6 py-10">
                <div
                  data-testid="box-shadow-generator-preview"
                  aria-label={t('box_shadow_generator.preview_aria')}
                  role="img"
                  className="h-24 w-40 rounded-md bg-card"
                  style={{ boxShadow: state.value }}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('box_shadow_generator.css_label')}
                  </Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCopy}
                    data-testid="box-shadow-generator-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                </div>
                <pre
                  data-testid="box-shadow-generator-css"
                  className="overflow-x-auto rounded-md border bg-muted/30 px-3 py-2 font-mono text-sm"
                >
                  <code>{state.css}</code>
                </pre>
              </div>

              <div className="flex items-center justify-between">
                {state.layerCount !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="box-shadow-generator-layer-count"
                  >
                    {t('box_shadow_generator.layer_count_chip', {
                      count: state.layerCount,
                    })}
                  </span>
                ) : (
                  <span />
                )}
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="box-shadow-generator-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="box-shadow-generator-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
