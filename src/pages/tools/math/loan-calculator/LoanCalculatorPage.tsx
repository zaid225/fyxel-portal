// Loan Calculator page (math.loan_calculator).
//
// principal + annual rate + years → monthly payment + total interest.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface LoanCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function LoanCalculatorPage({ category, tool }: LoanCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  monthly: number | null;
  totalPaid: number | null;
  totalInterest: number | null;
  payments: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', monthly: null, totalPaid: null, totalInterest: null, payments: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [principal, setPrincipal] = useState('250000');
  const [rate, setRate] = useState('6.5');
  const [years, setYears] = useState('30');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.loan_calculator',
      toolSlug: toolFullSlug,
      inputs: { principal: Number(principal), rate: Number(rate), years: Number(years) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        monthly: typeof o.monthly_payment === 'number' ? o.monthly_payment : null,
        totalPaid: typeof o.total_paid === 'number' ? o.total_paid : null,
        totalInterest: typeof o.total_interest === 'number' ? o.total_interest : null,
        payments: typeof o.payments === 'number' ? o.payments : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="loan-p">{t('loan_calculator.principal_label')}</Label>
              <Input id="loan-p" data-testid="loan-p" type="number" min={0} step={0.01}
                value={principal} onChange={(e) => setPrincipal(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="loan-r">{t('loan_calculator.rate_label')}</Label>
              <Input id="loan-r" data-testid="loan-r" type="number" min={0} step={0.01}
                value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="loan-y">{t('loan_calculator.years_label')}</Label>
              <Input id="loan-y" data-testid="loan-y" type="number" min={0} step={0.5}
                value={years} onChange={(e) => setYears(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="loan-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="loan-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.monthly !== null ? (
            <>
              <div className="rounded-md border bg-muted/30 p-6 text-center">
                <div className="text-xs text-muted-foreground">{t('loan_calculator.monthly_chip')}</div>
                <div data-testid="loan-monthly" className="font-mono text-4xl tabular-nums">{state.monthly}</div>
              </div>
              <dl className="grid grid-cols-3 gap-3" data-testid="loan-results">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('loan_calculator.total_paid_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="loan-total">{state.totalPaid}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('loan_calculator.total_interest_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="loan-interest">{state.totalInterest}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('loan_calculator.payments_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="loan-payments">{state.payments}</dd>
                </div>
              </dl>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="loan-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="loan-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
