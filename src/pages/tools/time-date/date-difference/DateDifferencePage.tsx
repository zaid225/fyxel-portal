// Date Difference page (time_date.date_difference).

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

export interface DateDifferencePageProps { category: PublicCategory; tool: PublicTool; }
export default function DateDifferencePage({ category, tool }: DateDifferencePageProps) {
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
  const [start, setStart] = useState('2024-01-01');
  const [end, setEnd] = useState(new Date().toISOString().slice(0, 10));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await timeDateRunner.run({
      toolId: 'time_date.date_difference',
      toolSlug: toolFullSlug,
      inputs: { start, end },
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
              <Label htmlFor="dd-start">{t('date_difference.start_label')}</Label>
              <Input id="dd-start" data-testid="dd-start" type="date" value={start}
                onChange={(e) => setStart(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dd-end">{t('date_difference.end_label')}</Label>
              <Input id="dd-end" data-testid="dd-end" type="date" value={end}
                onChange={(e) => setEnd(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div>
            <Button data-testid="dd-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="dd-error">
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
                <div data-testid="dd-summary" className="font-mono text-2xl tabular-nums">
                  {String(o.years)}y {String(o.months)}m {String(o.days_remainder)}d
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('date_difference.days_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="dd-days">{String(o.total_days)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('date_difference.hours_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="dd-hours">{String(o.total_hours)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('date_difference.minutes_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="dd-minutes">{String(o.total_minutes)}</dd>
                </div>
                <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                  <dt className="text-xs text-muted-foreground">{t('date_difference.seconds_chip')}</dt>
                  <dd className="font-mono text-base tabular-nums" data-testid="dd-seconds">{String(o.total_seconds)}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="dd-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
