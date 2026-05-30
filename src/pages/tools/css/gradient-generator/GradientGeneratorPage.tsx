// CSS Gradient Generator page (TOOL-css.gradient_generator — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST consumer of the `css-runner` shared chunk. The runner already
// ships 14 css-category tools live (gradient_generator, box_shadow,
// border_radius, glassmorphism, triangle, clippath, cubic_bezier,
// loader, checkbox, switch, glitch, pattern, flexbox, grid — see
// `src/lib/runners/css-runner.ts`). This ship pays the css-runner
// family's first-time UI cost; subsequent css-* tool pages
// (box_shadow_generator, border_radius_playground, …) inherit the same
// lazy chunk and only ship their own page module + locale block.
//
// First-ship-in-family side-effects (also pinned in __tests__):
//   1. New entry in `SHIPPED_TOOL_PAGES` → `'css.gradient_generator'`.
//   2. New entry in `CATEGORY_META` (fallback-manifest) for the `css`
//      category. Required because backend seeds only ship 8 launch
//      categories (text/json/code/image/svg/file/ai/media) and `css` is
//      a planning-level category that only the fallback path surfaces.
//   3. New locale block `gradient_generator` in
//      `public/locales/en-US/tools.json`.
//
// Runner contract pins (`src/lib/runners/css-runner.ts:226`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `colors` — array of `{ color, stop? }` objects OR
//      array of plain hex / rgb / hsl strings (auto-distributed stops).
//      Empty / missing → `VALIDATION_FAILED`. Each color is validated by
//      the runner's `validColor()` (hex 3/4/6/8 digit, rgb/rgba,
//      hsl/hsla, hsv/hsva, or a small CSS named-color subset).
//   2. `type` — `'linear' | 'radial' | 'conic'`. Default `'linear'`.
//      Unknown values → `VALIDATION_FAILED`.
//   3. `angle` — number (deg). Only consumed when type is `linear` or
//      `conic`. Defaults: 90 for linear, 0 for conic.
//   4. `shape` — `'circle' | 'ellipse'`. Only consumed when type is
//      `radial`. Default `'ellipse'`.
//   5. `position` — CSS position string ("center", "top left",
//      "50% 50%", …). Only consumed when type is `radial` or `conic`.
//      Default `'center'`.
//   6. Output `{ css, value, type, stop_count }` — `css` is the full
//      `background-image: ...;` declaration, `value` is just the
//      `...gradient(...)` function form (handy for Tailwind/inline use).
//
// What the body owns
// ─────────────────────────────────────────────────────────────────────────
//   - Type <Select> (linear / radial / conic).
//   - Dynamic color-stops list (Add / Remove, color text input + optional
//     stop% number per row, max 8 stops to keep the runner output cheap).
//   - Conditional controls:
//       linear → angle (number input, 0–360)
//       radial → shape (Select) + position (Input)
//       conic  → angle (number input, 0–360) + position (Input)
//   - Generate button → dispatches to `cssRunner`.
//   - Output card with a live preview swatch (200×120 with the generated
//     gradient applied), the full `background-image:` CSS (monospace,
//     selectable, Copy button), and a duration chip.
//   - Inline error block for VALIDATION_FAILED + HANDLER_THREW.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ColorPicker } from '@/components/ui/color-picker';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const GRADIENT_TYPES = ['linear', 'radial', 'conic'] as const;
type GradientType = (typeof GRADIENT_TYPES)[number];

const RADIAL_SHAPES = ['ellipse', 'circle'] as const;
type RadialShape = (typeof RADIAL_SHAPES)[number];

// Keep the stops list small so the runner output stays trivially cheap
// and the live preview doesn't degenerate into a 30-stop ribbon.
const MAX_STOPS = 8;
const MIN_STOPS = 2;

interface StopRow {
  /** Stable React key — independent of position so removing rows above
   * doesn't re-mount lower ones (preserves focus on the edited input). */
  key: string;
  color: string;
  /** Empty string = auto-distribute. Numeric string = explicit 0–100. */
  stop: string;
}

function makeKey(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `stop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_STOPS: StopRow[] = [
  { key: 'seed_a', color: '#6366f1', stop: '' },
  { key: 'seed_b', color: '#ec4899', stop: '' },
];

export interface GradientGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function GradientGeneratorPage({
  category,
  tool,
}: GradientGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <GradientGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  css: null,
  value: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : '';
}

/** Build the runner `colors` input from the editable stop rows.
 *  - Trims color strings (the runner's color matcher is strict on
 *    whitespace and we don't want trailing-space false negatives).
 *  - Sends `{color, stop}` only when `stop` parses as a finite number;
 *    otherwise sends `{color}` (lets the runner auto-distribute). */
function buildColorsInput(rows: StopRow[]): Array<{ color: string; stop?: number }> {
  return rows.map((row) => {
    const color = row.color.trim();
    const stopRaw = row.stop.trim();
    if (stopRaw === '') return { color };
    const n = Number(stopRaw);
    if (!Number.isFinite(n)) return { color };
    return { color, stop: n };
  });
}

function GradientGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [type, setType] = useState<GradientType>('linear');
  const [stops, setStops] = useState<StopRow[]>(DEFAULT_STOPS);
  const [angle, setAngle] = useState('90');
  const [shape, setShape] = useState<RadialShape>('ellipse');
  const [position, setPosition] = useState('center');
  const [state, setState] = useState<RunState>(INITIAL);

  function updateStop(key: string, patch: Partial<Omit<StopRow, 'key'>>) {
    setStops((prev) => prev.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function addStop() {
    if (stops.length >= MAX_STOPS) return;
    setStops((prev) => [...prev, { key: makeKey(), color: '#ffffff', stop: '' }]);
  }

  function removeStop(key: string) {
    if (stops.length <= MIN_STOPS) return;
    setStops((prev) => prev.filter((s) => s.key !== key));
  }

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const inputs: Record<string, unknown> = {
      type,
      colors: buildColorsInput(stops),
    };

    if (type === 'linear' || type === 'conic') {
      const n = Number(angle);
      if (Number.isFinite(n)) inputs.angle = n;
    }
    if (type === 'radial') {
      inputs.shape = shape;
      inputs.position = position;
    }
    if (type === 'conic') {
      inputs.position = position;
    }

    const result = await cssRunner.run({
      toolId: 'css.gradient_generator',
      toolSlug: toolFullSlug,
      inputs,
    });

    if (result.ok) {
      setState({
        status: 'success',
        css: readString(result.outputs, 'css'),
        value: readString(result.outputs, 'value'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        css: null,
        value: null,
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
  const canAddStop = stops.length < MAX_STOPS;
  const canRemoveStop = stops.length > MIN_STOPS;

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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="gradient-generator-type">
                {t('gradient_generator.type_label')}
              </Label>
              <Select
                value={type}
                onValueChange={(v) => setType(v as GradientType)}
              >
                <SelectTrigger
                  id="gradient-generator-type"
                  data-testid="gradient-generator-type"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GRADIENT_TYPES.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`gradient_generator.types.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(type === 'linear' || type === 'conic') ? (
              <div className="space-y-2">
                <Label htmlFor="gradient-generator-angle">
                  {t('gradient_generator.angle_label')}
                </Label>
                <Input
                  id="gradient-generator-angle"
                  data-testid="gradient-generator-angle"
                  type="number"
                  inputMode="numeric"
                  value={angle}
                  onChange={(e) => setAngle(e.target.value)}
                  min={0}
                  max={360}
                  step={1}
                  className="font-mono"
                />
              </div>
            ) : null}

            {type === 'radial' ? (
              <div className="space-y-2">
                <Label htmlFor="gradient-generator-shape">
                  {t('gradient_generator.shape_label')}
                </Label>
                <Select
                  value={shape}
                  onValueChange={(v) => setShape(v as RadialShape)}
                >
                  <SelectTrigger
                    id="gradient-generator-shape"
                    data-testid="gradient-generator-shape"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RADIAL_SHAPES.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {t(`gradient_generator.shapes.${opt}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {(type === 'radial' || type === 'conic') ? (
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="gradient-generator-position">
                  {t('gradient_generator.position_label')}
                </Label>
                <Input
                  id="gradient-generator-position"
                  data-testid="gradient-generator-position"
                  value={position}
                  onChange={(e) => setPosition(e.target.value)}
                  placeholder={t('gradient_generator.position_placeholder')}
                  className="font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  {t('gradient_generator.position_help')}
                </p>
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>{t('gradient_generator.stops_label')}</Label>
              <span className="text-xs text-muted-foreground">
                {t('gradient_generator.stops_counter', {
                  count: stops.length,
                  max: MAX_STOPS,
                })}
              </span>
            </div>
            <div className="space-y-2" data-testid="gradient-generator-stops">
              {stops.map((row, idx) => (
                <div
                  key={row.key}
                  className="grid grid-cols-[auto_1fr_120px_auto] items-center gap-2"
                  data-testid={`gradient-generator-stop-row-${idx}`}
                >
                  <ColorPicker
                    value={row.color || '#3b82f6'}
                    onChange={(next) => updateStop(row.key, { color: next })}
                    ariaLabel={t('gradient_generator.stop_color_aria', {
                      index: idx + 1,
                    })}
                    data-testid={`gradient-generator-stop-swatch-${idx}`}
                    size="sm"
                  />
                  <Input
                    aria-label={t('gradient_generator.stop_color_aria', {
                      index: idx + 1,
                    })}
                    data-testid={`gradient-generator-stop-color-${idx}`}
                    value={row.color}
                    onChange={(e) => updateStop(row.key, { color: e.target.value })}
                    placeholder="#3b82f6"
                    spellCheck={false}
                    className="font-mono"
                  />
                  <Input
                    aria-label={t('gradient_generator.stop_position_aria', {
                      index: idx + 1,
                    })}
                    data-testid={`gradient-generator-stop-position-${idx}`}
                    value={row.stop}
                    onChange={(e) => updateStop(row.key, { stop: e.target.value })}
                    placeholder={t('gradient_generator.stop_position_placeholder')}
                    inputMode="numeric"
                    spellCheck={false}
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeStop(row.key)}
                    disabled={!canRemoveStop}
                    aria-label={t('gradient_generator.stop_remove_aria', {
                      index: idx + 1,
                    })}
                    data-testid={`gradient-generator-stop-remove-${idx}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addStop}
              disabled={!canAddStop}
              data-testid="gradient-generator-add-stop"
              className="gap-2"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('gradient_generator.add_stop_cta')}
            </Button>
          </div>

          <div>
            <Button
              data-testid="gradient-generator-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('gradient_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="gradient-generator-error">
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
              <div
                data-testid="gradient-generator-preview"
                aria-label={t('gradient_generator.preview_aria')}
                role="img"
                className="h-32 w-full rounded-md border border-border shadow-sm"
                style={{ backgroundImage: state.value }}
              />

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('gradient_generator.css_label')}
                  </Label>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleCopy}
                    data-testid="gradient-generator-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                </div>
                <pre
                  data-testid="gradient-generator-css"
                  className="overflow-x-auto rounded-md border bg-muted/30 px-3 py-2 font-mono text-sm"
                >
                  <code>{state.css}</code>
                </pre>
              </div>

              {state.durationMs !== null ? (
                <div className="flex justify-end">
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="gradient-generator-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="gradient-generator-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
