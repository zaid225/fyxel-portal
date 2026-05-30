// Color Shade Generator page (color.color_shade_generator).
//
// Color input + mode select (shades/tints/tones) + steps. Runner returns
// { mode, base, colors[] }. Page renders the resulting gradient strip of
// click-to-copy swatches.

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

const MODE_OPTIONS = ['shades', 'tints', 'tones'] as const;
type Mode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: Mode = 'shades';
const DEFAULT_STEPS = 10;

export interface ColorShadeGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ColorShadeGeneratorPage({ category, tool }: ColorShadeGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  colors: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', colors: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color, setColor] = useState('#3b82f6');
  const [mode, setMode] = useState<Mode>(DEFAULT_MODE);
  const [steps, setSteps] = useState<string>(String(DEFAULT_STEPS));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsedSteps = Number(steps);
    const result = await colorConverterRunner.run({
      toolId: 'color.color_shade_generator',
      toolSlug: toolFullSlug,
      inputs: { color, mode, steps: Number.isFinite(parsedSteps) ? parsedSteps : DEFAULT_STEPS },
    });
    if (result.ok) {
      const colors = Array.isArray(result.outputs.colors) ? (result.outputs.colors as string[]) : null;
      setState({ status: 'success', colors, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
            <Label htmlFor="color-shade-generator-color">{t('color_shade_generator.color_label')}</Label>
            <Input id="color-shade-generator-color" data-testid="color-shade-generator-color" type="text"
              value={color} onChange={(e) => setColor(e.target.value)}
              placeholder="#3b82f6" className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="color-shade-generator-mode">{t('color_shade_generator.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="color-shade-generator-mode" data-testid="color-shade-generator-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`color_shade_generator.mode_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('color_shade_generator.mode_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="color-shade-generator-steps">{t('color_shade_generator.steps_label')}</Label>
              <Input id="color-shade-generator-steps" data-testid="color-shade-generator-steps" type="number"
                inputMode="numeric" min={3} max={20} step={1}
                value={steps} onChange={(e) => setSteps(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('color_shade_generator.steps_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="color-shade-generator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-shade-generator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.colors !== null ? (
            <>
              <div className="grid grid-cols-5 gap-2 sm:grid-cols-10" data-testid="color-shade-generator-swatches">
                {state.colors.map((hex, i) => (
                  <button
                    key={`${hex}-${i}`}
                    type="button"
                    onClick={() => copySwatch(hex)}
                    data-testid={`color-shade-generator-swatch-${i}`}
                    className="group flex flex-col items-stretch overflow-hidden rounded-sm border text-left transition-shadow hover:shadow-md"
                  >
                    <div className="h-16 w-full" style={{ backgroundColor: hex }} />
                    <div className="px-1 py-0.5 text-[10px] font-mono uppercase">{hex}</div>
                  </button>
                ))}
              </div>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="color-shade-generator-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="color-shade-generator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
