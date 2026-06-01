// Age Calculator page (time_date.age_calculator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AgeCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AgeCalculatorPage({ category, tool }: AgeCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [birth, setBirth] = useState('2000-01-01');
  const [ref, setRef] = useState(new Date().toISOString().slice(0, 10));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await timeDateRunner.run({
      toolId: 'time_date.age_calculator',
      toolSlug: toolFullSlug,
      inputs: { birth_date: birth, reference_date: ref },
    });
    if (result.ok) {
      setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const o = state.outputs;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ac-birth">{t('age_calculator.birth_label')}</Label>
              <Input id="ac-birth" data-testid="ac-birth" type="date" value={birth}
                onChange={(e) => setBirth(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ac-ref">{t('age_calculator.reference_label')}</Label>
              <Input id="ac-ref" data-testid="ac-ref" type="date" value={ref}
                onChange={(e) => setRef(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div>
            <Button data-testid="ac-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ac-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && o ? (
            <>
              <div className="rounded-md border bg-muted/30 p-6 text-center">
                <div data-testid="ac-age" className="font-mono text-4xl tabular-nums">{String(o.years)}</div>
                <div className="text-xs text-muted-foreground">{t('age_calculator.years_unit')}</div>
              </div>
              <dl className="grid grid-cols-3 gap-3">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('age_calculator.months_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="ac-months">{String(o.months)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('age_calculator.days_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="ac-days">{String(o.days)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('age_calculator.total_days_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="ac-total-days">{String(o.total_days)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ac-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
