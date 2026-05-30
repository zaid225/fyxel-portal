// Color Mixer page (color.color_mixer).
//
// 2 color inputs + ratio slider + mode select. Runner returns the mixed
// color in multiple formats. Output shape: { hex, rgb, hsl, ... }.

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

const MODE_OPTIONS = ['rgb', 'hsl'] as const;
type Mode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: Mode = 'rgb';
const DEFAULT_RATIO = 0.5;

export interface ColorMixerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ColorMixerPage({ category, tool }: ColorMixerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hex: string | null;
  rgb: string | null;
  hsl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', hex: null, rgb: null, hsl: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color1, setColor1] = useState('#3b82f6');
  const [color2, setColor2] = useState('#ef4444');
  const [ratio, setRatio] = useState<string>(String(DEFAULT_RATIO));
  const [mode, setMode] = useState<Mode>(DEFAULT_MODE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsedRatio = Number(ratio);
    const result = await colorConverterRunner.run({
      toolId: 'color.color_mixer',
      toolSlug: toolFullSlug,
      inputs: { color1, color2, ratio: Number.isFinite(parsedRatio) ? parsedRatio : DEFAULT_RATIO, mode },
    });
    if (result.ok) {
      const hex = typeof result.outputs.hex === 'string' ? result.outputs.hex : null;
      const rgb = typeof result.outputs.rgb === 'string' ? result.outputs.rgb : null;
      const hsl = typeof result.outputs.hsl === 'string' ? result.outputs.hsl : null;
      setState({ status: 'success', hex, rgb, hsl, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.hex === null) return;
    try { await navigator.clipboard.writeText(state.hex); toast.success(t('shell.copied')); }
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="color-mixer-color1">{t('color_mixer.color1_label')}</Label>
              <div className="flex items-center gap-3">
                <Input id="color-mixer-color1" data-testid="color-mixer-color1" type="text"
                  value={color1} onChange={(e) => setColor1(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: color1 }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="color-mixer-color2">{t('color_mixer.color2_label')}</Label>
              <div className="flex items-center gap-3">
                <Input id="color-mixer-color2" data-testid="color-mixer-color2" type="text"
                  value={color2} onChange={(e) => setColor2(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: color2 }} />
              </div>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="color-mixer-ratio">{t('color_mixer.ratio_label')}</Label>
              <Input id="color-mixer-ratio" data-testid="color-mixer-ratio" type="number"
                inputMode="decimal" min={0} max={1} step={0.05}
                value={ratio} onChange={(e) => setRatio(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('color_mixer.ratio_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="color-mixer-mode">{t('color_mixer.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="color-mixer-mode" data-testid="color-mixer-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`color_mixer.mode_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid="color-mixer-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-mixer-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.hex !== null ? (
            <>
              <div className="flex items-center gap-4">
                <div data-testid="color-mixer-swatch" className="h-24 w-24 rounded-md border shadow-sm"
                  style={{ backgroundColor: state.hex }} aria-label="mixed color" />
                <div className="space-y-1">
                  <div className="font-mono text-2xl uppercase" data-testid="color-mixer-hex">{state.hex}</div>
                  {state.rgb ? <div className="text-xs font-mono text-muted-foreground">{state.rgb}</div> : null}
                  {state.hsl ? <div className="text-xs font-mono text-muted-foreground">{state.hsl}</div> : null}
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="color-mixer-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('color_mixer.copy_hex')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="color-mixer-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="color-mixer-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
