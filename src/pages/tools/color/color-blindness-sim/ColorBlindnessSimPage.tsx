// Color Blindness Simulator page (color.color_blindness_sim).
//
// Color input + CVD type select (7 types). Runner returns { type,
// original, simulated, rgb_object } — page renders side-by-side swatches.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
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

const TYPE_OPTIONS = [
  'protanopia', 'deuteranopia', 'tritanopia', 'achromatopsia',
  'protanomaly', 'deuteranomaly', 'tritanomaly',
] as const;
type CvdType = (typeof TYPE_OPTIONS)[number];
const DEFAULT_TYPE: CvdType = 'deuteranopia';

export interface ColorBlindnessSimPageProps { category: PublicCategory; tool: PublicTool; }
export default function ColorBlindnessSimPage({ category, tool }: ColorBlindnessSimPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  original: string | null;
  simulated: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', original: null, simulated: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color, setColor] = useState('#3b82f6');
  const [type, setType] = useState<CvdType>(DEFAULT_TYPE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await colorConverterRunner.run({
      toolId: 'color.color_blindness_sim',
      toolSlug: toolFullSlug,
      inputs: { color, type },
    });
    if (result.ok) {
      const original = typeof result.outputs.original === 'string' ? result.outputs.original : null;
      const simulated = typeof result.outputs.simulated === 'string' ? result.outputs.simulated : null;
      setState({ status: 'success', original, simulated, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.simulated === null) return;
    try { await navigator.clipboard.writeText(state.simulated); toast.success(t('shell.copied')); }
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
            <Label htmlFor="color-blindness-sim-color">{t('color_blindness_sim.color_label')}</Label>
            <Input id="color-blindness-sim-color" data-testid="color-blindness-sim-color" type="text"
              value={color} onChange={(e) => setColor(e.target.value)}
              placeholder="#3b82f6" className="font-mono" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="color-blindness-sim-type">{t('color_blindness_sim.type_label')}</Label>
            <Select value={type} onValueChange={(v) => setType(v as CvdType)}>
              <SelectTrigger id="color-blindness-sim-type" data-testid="color-blindness-sim-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TYPE_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>{t(`color_blindness_sim.type_options.${opt}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('color_blindness_sim.help')}</p>
          </div>
          <div>
            <Button data-testid="color-blindness-sim-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-blindness-sim-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.original !== null && state.simulated !== null ? (
            <>
              <div className="grid grid-cols-2 gap-4" data-testid="color-blindness-sim-swatches">
                <div className="flex flex-col items-stretch overflow-hidden rounded-md border">
                  <div className="h-32 w-full" style={{ backgroundColor: state.original }} data-testid="color-blindness-sim-original-swatch" />
                  <div className="bg-muted/30 px-3 py-2 text-center text-xs">
                    <div className="font-medium text-muted-foreground">{t('color_blindness_sim.original_label')}</div>
                    <div className="font-mono uppercase">{state.original}</div>
                  </div>
                </div>
                <div className="flex flex-col items-stretch overflow-hidden rounded-md border">
                  <div className="h-32 w-full" style={{ backgroundColor: state.simulated }} data-testid="color-blindness-sim-simulated-swatch" />
                  <div className="bg-muted/30 px-3 py-2 text-center text-xs">
                    <div className="font-medium text-muted-foreground">{t('color_blindness_sim.simulated_label')}</div>
                    <div className="font-mono uppercase">{state.simulated}</div>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="color-blindness-sim-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('color_blindness_sim.copy_simulated')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="color-blindness-sim-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="color-blindness-sim-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
