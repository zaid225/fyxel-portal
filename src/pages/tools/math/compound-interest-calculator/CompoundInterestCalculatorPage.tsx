// Compound Interest Calculator page (math.compound_interest_calculator).
//
// A = P(1 + r/n)^(nt). principal + rate + years + compounds_per_year.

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

export interface CompoundInterestCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CompoundInterestCalculatorPage({ category, tool }: CompoundInterestCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  finalAmount: number | null;
  interestEarned: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', finalAmount: null, interestEarned: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [principal, setPrincipal] = useState('10000');
  const [rate, setRate] = useState('5');
  const [years, setYears] = useState('10');
  const [freq, setFreq] = useState('12');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.compound_interest_calculator',
      toolSlug: toolFullSlug,
      inputs: { principal: Number(principal), rate: Number(rate), years: Number(years), compounds_per_year: Number(freq) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        finalAmount: typeof o.final_amount === 'number' ? o.final_amount : null,
        interestEarned: typeof o.interest_earned === 'number' ? o.interest_earned : null,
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ci-p">{t('compound_interest_calculator.principal_label')}</Label>
              <Input id="ci-p" data-testid="ci-p" type="number" min={0} step={0.01}
                value={principal} onChange={(e) => setPrincipal(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ci-r">{t('compound_interest_calculator.rate_label')}</Label>
              <Input id="ci-r" data-testid="ci-r" type="number" min={0} step={0.01}
                value={rate} onChange={(e) => setRate(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ci-y">{t('compound_interest_calculator.years_label')}</Label>
              <Input id="ci-y" data-testid="ci-y" type="number" min={0} step={0.5}
                value={years} onChange={(e) => setYears(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ci-n">{t('compound_interest_calculator.compounds_label')}</Label>
              <Input id="ci-n" data-testid="ci-n" type="number" min={1} step={1}
                value={freq} onChange={(e) => setFreq(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('compound_interest_calculator.compounds_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="ci-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ci-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.finalAmount !== null ? (
            <>
              <dl className="grid grid-cols-2 gap-3" data-testid="ci-results">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('compound_interest_calculator.final_chip')}</dt>
                  <dd className="font-mono text-xl tabular-nums" data-testid="ci-final">{state.finalAmount}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('compound_interest_calculator.interest_chip')}</dt>
                  <dd className="font-mono text-xl tabular-nums" data-testid="ci-interest">{state.interestEarned}</dd>
                </div>
              </dl>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="ci-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ci-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
