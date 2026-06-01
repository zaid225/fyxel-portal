// BMI Calculator page (math.bmi_calculator).
//
// metric (kg, cm) or imperial (lb, in) → BMI + WHO category.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = ['metric', 'imperial'] as const;
type Unit = (typeof UNITS)[number];

export interface BmiCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function BmiCalculatorPage({ category, tool }: BmiCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  bmi: number | null;
  cat: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', bmi: null, cat: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [unit, setUnit] = useState<Unit>('metric');
  const [weight, setWeight] = useState('70');
  const [height, setHeight] = useState('175');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = { unit };
    if (unit === 'metric') {
      inputs.weight_kg = Number(weight);
      inputs.height_cm = Number(height);
    } else {
      inputs.weight_lb = Number(weight);
      inputs.height_in = Number(height);
    }
    const result = await mathRunner.run({
      toolId: 'math.bmi_calculator',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        bmi: typeof o.bmi === 'number' ? o.bmi : null,
        cat: typeof o.category === 'string' ? o.category : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const weightLabel = unit === 'metric' ? 'weight_kg_label' : 'weight_lb_label';
  const heightLabel = unit === 'metric' ? 'height_cm_label' : 'height_in_label';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="bmi-unit">{t('bmi_calculator.unit_label')}</Label>
            <Select value={unit} onValueChange={(v) => setUnit(v as Unit)}>
              <SelectTrigger id="bmi-unit" data-testid="bmi-unit"><SelectValue /></SelectTrigger>
              <SelectContent>
                {UNITS.map((u) => <SelectItem key={u} value={u}>{t(`bmi_calculator.unit_options.${u}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="bmi-weight">{t(`bmi_calculator.${weightLabel}`)}</Label>
              <Input id="bmi-weight" data-testid="bmi-weight" type="number" min={0} step={0.1}
                value={weight} onChange={(e) => setWeight(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="bmi-height">{t(`bmi_calculator.${heightLabel}`)}</Label>
              <Input id="bmi-height" data-testid="bmi-height" type="number" min={0} step={0.1}
                value={height} onChange={(e) => setHeight(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="bmi-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="bmi-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.bmi !== null ? (
            <>
              <div className="rounded-md border bg-muted/30 p-6 text-center">
                <div data-testid="bmi-value" className="font-mono text-4xl tabular-nums">{state.bmi}</div>
                {state.cat ? <div className="mt-1 text-sm text-muted-foreground" data-testid="bmi-category">{state.cat}</div> : null}
              </div>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="bmi-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="bmi-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
