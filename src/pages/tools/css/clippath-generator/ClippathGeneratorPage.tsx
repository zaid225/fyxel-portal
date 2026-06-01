// Clip-Path Generator page (css.clippath_generator).
//
// Preset select (9 shapes) → clip-path: polygon(...) CSS. Preview: a
// colored box with the clip-path applied.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const PRESET_OPTIONS = ['triangle', 'trapezoid', 'parallelogram', 'rhombus', 'pentagon', 'hexagon', 'star', 'arrow', 'speech_bubble', 'zigzag'] as const;
type Preset = (typeof PRESET_OPTIONS)[number];

export interface ClippathGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ClippathGeneratorPage({ category, tool }: ClippathGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  css: string | null;
  value: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', css: null, value: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [preset, setPreset] = useState<Preset>('hexagon');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.clippath_generator',
      toolSlug: toolFullSlug,
      inputs: { preset },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const value = typeof result.outputs.value === 'string' ? result.outputs.value : null;
      setState({ status: 'success', css, value, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.css === null) return;
    try { await navigator.clipboard.writeText(state.css); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="cp-preset">{t('clippath_generator.preset_label')}</Label>
            <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
              <SelectTrigger id="cp-preset" data-testid="cp-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PRESET_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{t(`clippath_generator.preset_options.${opt}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Button data-testid="cp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null && state.value !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('clippath_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-12 border">
                <div data-testid="cp-preview" className="h-48 w-48 bg-gradient-to-br from-blue-500 to-purple-600 shadow-lg" style={{ clipPath: state.value }} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="cp-css" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="cp-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="cp-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="cp-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
