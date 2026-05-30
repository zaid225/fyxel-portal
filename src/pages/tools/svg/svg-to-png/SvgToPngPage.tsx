// SVG to PNG page (TOOL-svg.svg_to_png — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST shipped page on the `svg-client-runner` family. The runner's
// `svgToPng` handler raster-renders the SVG into a PNG `data:` URL using
// a browser `<canvas>` + `Image`. This page is the only UI surface that
// exercises the async-handler dispatch widening (svg-client-runner now
// awaits handler return values, mirroring the code-formatter widening
// the js_beautify ship landed two weeks ago).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`svg`) for the SVG source.
//   - Scale <Select> (1x / 2x / 3x / 4x).
//   - Background <Input> for an optional flat-fill color (default
//     'transparent' keeps the alpha channel).
//   - Run button → dispatches to `svgClientRunner`.
//   - Output card: rendered `<img>` preview (the runner returns a data
//     URL, so the preview is a pure `src` swap — no extra Blob plumbing),
//     a Download button (`<a href={dataUrl} download>`), and chips for
//     dimensions, byte size, and duration.
//   - Inline `<Alert>` for VALIDATION_FAILED / HANDLER_THREW. NOT for
//     NOT_IMPLEMENTED — the runner's svg_to_png handler is LIVE post-ship.
//
// Runner contract pins (`src/lib/runners/svg-client-runner.ts:svgToPng`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `svg: string` containing an `<svg` root element.
//      Missing / empty / non-SVG → VALIDATION_FAILED.
//   2. `scale` defaults to 1; clamped to [0.1, 6]. The page UI exposes
//      the four common multipliers; future tasks can widen the range
//      without touching the runner.
//   3. `background` defaults to 'transparent' (no fillRect). Any other
//      string is set as the canvas `fillStyle` before drawImage — invalid
//      CSS colors silently fall back to the browser's default (black on
//      most engines), which is a known limitation. Users can preview
//      before downloading.
//   4. Output shape: { png_data_url, width, height, svg_width, svg_height,
//      scale, byte_size }. The page reads all six.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ImageDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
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
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SCALE_OPTIONS = ['1', '2', '3', '4'] as const;
type ScaleOption = (typeof SCALE_OPTIONS)[number];
const DEFAULT_SCALE: ScaleOption = '1';

export interface SvgToPngPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function SvgToPngPage({ category, tool }: SvgToPngPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <SvgToPngBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  pngDataUrl: string | null;
  width: number | null;
  height: number | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  pngDataUrl: null,
  width: null,
  height: null,
  byteSize: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function SvgToPngBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState('');
  const [scale, setScale] = useState<ScaleOption>(DEFAULT_SCALE);
  const [background, setBackground] = useState('transparent');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await svgClientRunner.run({
      toolId: 'svg.svg_to_png',
      toolSlug: toolFullSlug,
      inputs: {
        svg,
        scale: Number(scale),
        background: background.trim() || 'transparent',
      },
    });

    if (result.ok) {
      setState({
        status: 'success',
        pngDataUrl: readString(result.outputs, 'png_data_url'),
        width: readNumber(result.outputs, 'width'),
        height: readNumber(result.outputs, 'height'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        pngDataUrl: null,
        width: null,
        height: null,
        byteSize: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const showOutput =
    state.status === 'success' && state.pngDataUrl !== null && state.pngDataUrl.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="svg-to-png-input">{t('svg_to_png.svg_label')}</Label>
            <Textarea
              id="svg-to-png-input"
              data-testid="svg-to-png-input"
              rows={10}
              value={svg}
              onChange={(e) => setSvg(e.target.value)}
              placeholder={t('svg_to_png.svg_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('svg_to_png.svg_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="svg-to-png-scale">{t('svg_to_png.scale_label')}</Label>
              <Select value={scale} onValueChange={(v) => setScale(v as ScaleOption)}>
                <SelectTrigger
                  id="svg-to-png-scale"
                  data-testid="svg-to-png-scale"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCALE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`svg_to_png.scale_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('svg_to_png.scale_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="svg-to-png-background">
                {t('svg_to_png.background_label')}
              </Label>
              <Input
                id="svg-to-png-background"
                data-testid="svg-to-png-background"
                value={background}
                onChange={(e) => setBackground(e.target.value)}
                placeholder={t('svg_to_png.background_placeholder')}
                className="font-mono text-sm"
              />
              <p className="text-xs text-muted-foreground">
                {t('svg_to_png.background_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="svg-to-png-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <ImageDown className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('svg_to_png.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="svg-to-png-error">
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
          {showOutput && state.pngDataUrl !== null ? (
            <div className="space-y-3">
              <div className="flex justify-center rounded-md border bg-[image:repeating-conic-gradient(theme(colors.muted/30)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px] p-4">
                <img
                  data-testid="svg-to-png-preview"
                  src={state.pngDataUrl}
                  alt={t('svg_to_png.preview_aria', {
                    width: state.width ?? 0,
                    height: state.height ?? 0,
                  })}
                  className="max-h-[32rem] max-w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2">
                  <a
                    data-testid="svg-to-png-download"
                    href={state.pngDataUrl}
                    download="svg-to-png.png"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {t('svg_to_png.download_cta')}
                  </a>
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.width !== null && state.height !== null ? (
                    <span data-testid="svg-to-png-dimensions">
                      {t('svg_to_png.dimensions_chip', {
                        width: state.width,
                        height: state.height,
                      })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="svg-to-png-bytes">
                      {t('svg_to_png.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="svg-to-png-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="svg-to-png-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
