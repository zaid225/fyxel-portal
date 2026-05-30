// Color Palette page (color.color_palette).
//
// Color input + scheme select + count. Runner returns { scheme, palette
// (array of hex), base } — page renders the palette as a horizontal swatch
// grid with each swatch click-to-copy.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SCHEME_OPTIONS = ['complementary', 'analogous', 'triadic', 'tetradic', 'split-complementary', 'monochromatic'] as const;
type Scheme = (typeof SCHEME_OPTIONS)[number];
const DEFAULT_SCHEME: Scheme = 'complementary';
const DEFAULT_COUNT = 5;

export interface ColorPalettePageProps { category: PublicCategory; tool: PublicTool; }
export default function ColorPalettePage({ category, tool }: ColorPalettePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  palette: string[] | null;
  scheme: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', palette: null, scheme: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color, setColor] = useState('#3b82f6');
  const [scheme, setScheme] = useState<Scheme>(DEFAULT_SCHEME);
  const [count, setCount] = useState<string>(String(DEFAULT_COUNT));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsedCount = Number(count);
    const result = await colorConverterRunner.run({
      toolId: 'color.color_palette',
      toolSlug: toolFullSlug,
      inputs: { color, scheme, count: Number.isFinite(parsedCount) ? parsedCount : DEFAULT_COUNT },
    });
    if (result.ok) {
      const palette = Array.isArray(result.outputs.palette) ? (result.outputs.palette as string[]) : null;
      const schemeOut = typeof result.outputs.scheme === 'string' ? result.outputs.scheme : null;
      setState({ status: 'success', palette, scheme: schemeOut, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function copySwatch(hex: string) {
    try { await navigator.clipboard.writeText(hex); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="color-palette-color">{t('color_palette.color_label')}</Label>
            <Input id="color-palette-color" data-testid="color-palette-color" type="text"
              value={color} onChange={(e) => setColor(e.target.value)}
              placeholder="#3b82f6" className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="color-palette-scheme">{t('color_palette.scheme_label')}</Label>
              <Select value={scheme} onValueChange={(v) => setScheme(v as Scheme)}>
                <SelectTrigger id="color-palette-scheme" data-testid="color-palette-scheme">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SCHEME_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`color_palette.scheme_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="color-palette-count">{t('color_palette.count_label')}</Label>
              <Input id="color-palette-count" data-testid="color-palette-count" type="number"
                inputMode="numeric" min={2} max={12} step={1}
                value={count} onChange={(e) => setCount(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('color_palette.count_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="color-palette-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-palette-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.palette !== null ? (
            <>
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-6" data-testid="color-palette-swatches">
                {state.palette.map((hex, i) => (
                  <button
                    key={`${hex}-${i}`}
                    type="button"
                    onClick={() => copySwatch(hex)}
                    data-testid={`color-palette-swatch-${i}`}
                    className="group flex flex-col items-stretch overflow-hidden rounded-md border text-left transition-shadow hover:shadow-md"
                  >
                    <div className="h-24 w-full" style={{ backgroundColor: hex }} />
                    <div className="px-2 py-1 text-xs font-mono uppercase">{hex}</div>
                  </button>
                ))}
              </div>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="color-palette-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="color-palette-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
