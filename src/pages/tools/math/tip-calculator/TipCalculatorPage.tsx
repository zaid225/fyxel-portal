// Tip Calculator page (math.tip_calculator).
//
// bill + tip% + people → split.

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

export interface TipCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TipCalculatorPage({ category, tool }: TipCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  tip: number | null;
  total: number | null;
  perPerson: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', tip: null, total: null, perPerson: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [bill, setBill] = useState('100');
  const [tipPct, setTipPct] = useState('15');
  const [people, setPeople] = useState('2');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.tip_calculator',
      toolSlug: toolFullSlug,
      inputs: { bill: Number(bill), tip_percent: Number(tipPct), people: Number(people) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        tip: typeof o.tip === 'number' ? o.tip : null,
        total: typeof o.total === 'number' ? o.total : null,
        perPerson: typeof o.per_person === 'number' ? o.per_person : null,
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
              <Label htmlFor="tip-bill">{t('tip_calculator.bill_label')}</Label>
              <Input id="tip-bill" data-testid="tip-bill" type="number" min={0} step={0.01}
                value={bill} onChange={(e) => setBill(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tip-pct">{t('tip_calculator.tip_percent_label')}</Label>
              <Input id="tip-pct" data-testid="tip-pct" type="number" min={0} step={0.5}
                value={tipPct} onChange={(e) => setTipPct(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tip-people">{t('tip_calculator.people_label')}</Label>
              <Input id="tip-people" data-testid="tip-people" type="number" min={1} step={1}
                value={people} onChange={(e) => setPeople(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="tip-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tip-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.total !== null ? (
            <>
              <dl className="grid grid-cols-3 gap-3" data-testid="tip-results">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('tip_calculator.tip_chip')}</dt>
                  <dd className="font-mono text-xl tabular-nums" data-testid="tip-tip">{state.tip}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('tip_calculator.total_chip')}</dt>
                  <dd className="font-mono text-xl tabular-nums" data-testid="tip-total">{state.total}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('tip_calculator.per_person_chip')}</dt>
                  <dd className="font-mono text-xl tabular-nums" data-testid="tip-per-person">{state.perPerson}</dd>
                </div>
              </dl>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="tip-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tip-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
