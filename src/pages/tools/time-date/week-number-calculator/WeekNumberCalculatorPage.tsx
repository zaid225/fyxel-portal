// Week Number Calculator (time_date.week_number_calculator).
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

export interface WeekNumberCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function WeekNumberCalculatorPage({ category, tool }: WeekNumberCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [date, setDate] = useState('2026-06-02');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await timeDateRunner.run({ toolId: 'time_date.week_number_calculator', toolSlug: slug, inputs: { date } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="wnc-date">{t('week_number_calculator.date_label')}</Label>
            <Input id="wnc-date" data-testid="wnc-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <Button onClick={run} disabled={!date || state.status === 'running'} size="lg" className="gap-2" data-testid="wnc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t(state.ec === 'VALIDATION_FAILED' ? 'shell.error_validation' : 'shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label={t('week_number_calculator.iso_week_label')} value={`W${state.o.iso_week}`} sub={String(state.o.iso_format ?? '')} testid="wnc-iso" big />
              <Stat label={t('week_number_calculator.us_week_label')} value={`W${state.o.us_week}`} testid="wnc-us" />
              <Stat label={t('week_number_calculator.day_of_week_label')} value={String(state.o.day_of_week ?? '')} testid="wnc-dow" />
              <Stat label={t('week_number_calculator.day_of_year_label')} value={String(state.o.day_of_year ?? '')} testid="wnc-doy" />
              <Stat label={t('week_number_calculator.days_remaining_label')} value={String(state.o.days_remaining_in_year ?? '')} testid="wnc-rem" />
              <Stat label={t('week_number_calculator.quarter_label')} value={`Q${state.o.quarter}`} testid="wnc-q" />
              <Stat label={t('week_number_calculator.weeks_in_year_label')} value={String(state.o.weeks_in_year ?? '')} testid="wnc-wy" />
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}

function Stat({ label, value, sub, testid, big }: { label: string; value: string; sub?: string; testid: string; big?: boolean }) {
  return (
    <div className="rounded-md border bg-muted/20 px-3 py-3">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`font-mono tabular-nums ${big ? 'text-2xl font-semibold' : 'text-lg'}`} data-testid={testid}>{value}</dd>
      {sub ? <p className="mt-0.5 text-xs text-muted-foreground font-mono">{sub}</p> : null}
    </div>
  );
}
