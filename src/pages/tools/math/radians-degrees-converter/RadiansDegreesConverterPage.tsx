// Radians ↔ Degrees Converter page (math.radians_degrees_converter).
//
// Runner: { value: number, from: 'degrees'|'radians' }
//   → { degrees, radians, from, sin, cos, tan }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type FromUnit = 'degrees' | 'radians';

export interface RadiansDegreesConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function RadiansDegreesConverterPage({ category, tool }: RadiansDegreesConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  degrees: number | null;
  radians: number | null;
  sin: number | null;
  cos: number | null;
  tan: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', degrees: null, radians: null, sin: null, cos: null, tan: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [value, setValue] = useState('45');
  const [from, setFrom] = useState<FromUnit>('degrees');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.radians_degrees_converter',
      toolSlug: toolFullSlug,
      inputs: { value: Number(value), from },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        degrees: typeof o.degrees === 'number' ? o.degrees : null,
        radians: typeof o.radians === 'number' ? o.radians : null,
        sin: typeof o.sin === 'number' ? o.sin : null,
        cos: typeof o.cos === 'number' ? o.cos : null,
        tan: typeof o.tan === 'number' ? o.tan : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  function handleSwap() {
    // Swap the "from" unit; user's value is kept verbatim so they can see
    // how the same number interprets differently in the other unit.
    setFrom((f) => (f === 'degrees' ? 'radians' : 'degrees'));
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr]">
            <div className="space-y-2">
              <Label htmlFor="rad-deg-value">{t('radians_degrees_converter.value_label')}</Label>
              <Input
                id="rad-deg-value" data-testid="rad-deg-value" value={value}
                onChange={(e) => setValue(e.target.value)} inputMode="decimal"
                className="font-mono"
              />
            </div>
            <Button
              variant="ghost" size="icon" className="self-end mb-1"
              onClick={handleSwap} data-testid="rad-deg-swap"
              aria-label={t('radians_degrees_converter.swap_aria')}
            >
              <ArrowLeftRight className="h-4 w-4" />
            </Button>
            <div className="space-y-2">
              <Label htmlFor="rad-deg-from">{t('radians_degrees_converter.from_label')}</Label>
              <Select value={from} onValueChange={(v) => setFrom(v as FromUnit)}>
                <SelectTrigger id="rad-deg-from" data-testid="rad-deg-from">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="degrees">{t('radians_degrees_converter.from_options.degrees')}</SelectItem>
                  <SelectItem value="radians">{t('radians_degrees_converter.from_options.radians')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button data-testid="rad-deg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Play className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('radians_degrees_converter.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rad-deg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.degrees !== null && state.radians !== null ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border p-4" data-testid="rad-deg-degrees">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('radians_degrees_converter.degrees_label')}</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums">{state.degrees}°</div>
                </div>
                <div className="rounded-md border p-4" data-testid="rad-deg-radians">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('radians_degrees_converter.radians_label')}</div>
                  <div className="text-2xl font-semibold font-mono tabular-nums">{state.radians} rad</div>
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('radians_degrees_converter.trig_label')}
                </Label>
                <div className="flex flex-wrap gap-2 text-xs">
                  <Badge variant="outline" className="font-mono" data-testid="rad-deg-sin">sin = {state.sin}</Badge>
                  <Badge variant="outline" className="font-mono" data-testid="rad-deg-cos">cos = {state.cos}</Badge>
                  <Badge variant="outline" className="font-mono" data-testid="rad-deg-tan">tan = {state.tan}</Badge>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rad-deg-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
