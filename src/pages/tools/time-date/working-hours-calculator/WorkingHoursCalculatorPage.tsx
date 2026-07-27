// Working Hours Calculator (time_date.working_hours_calculator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface WorkingHoursCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function WorkingHoursCalculatorPage({ category, tool }: WorkingHoursCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [start, setStart] = useState('2026-06-01');
  const [end, setEnd] = useState('2026-06-30');
  const [hpd, setHpd] = useState('8');
  const [holidays, setHolidays] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await timeDateRunner.run({ toolId: 'time_date.working_hours_calculator', toolSlug: slug, inputs: { start, end, hours_per_day: Number(hpd), holidays } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="whc-start">{t('working_hours_calculator.start_label')}</Label>
              <Input id="whc-start" data-testid="whc-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="whc-end">{t('working_hours_calculator.end_label')}</Label>
              <Input id="whc-end" data-testid="whc-end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="whc-hpd">{t('working_hours_calculator.hours_per_day_label')}</Label>
              <Input id="whc-hpd" data-testid="whc-hpd" type="number" min={1} max={24} value={hpd} onChange={(e) => setHpd(e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="whc-h">{t('working_hours_calculator.holidays_label')}</Label>
            <Textarea id="whc-h" data-testid="whc-h" rows={3} value={holidays} onChange={(e) => setHolidays(e.target.value)} placeholder="2026-06-15, 2026-06-20" />
            <p className="text-xs text-muted-foreground">{t('working_hours_calculator.holidays_help')}</p>
          </div>
          <Button onClick={run} disabled={!start || !end || state.status === 'running'} size="lg" className="gap-2" data-testid="whc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t(state.ec === 'VALIDATION_FAILED' ? 'shell.error_validation' : 'shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Stat label={t('working_hours_calculator.working_days_label')} value={String(state.o.working_days)} testid="whc-wd" big />
              <Stat label={t('working_hours_calculator.working_hours_label')} value={String(state.o.working_hours)} testid="whc-wh" big />
              <Stat label={t('working_hours_calculator.total_days_label')} value={String(state.o.total_days)} testid="whc-td" />
              <Stat label={t('working_hours_calculator.weekend_days_label')} value={String(state.o.weekend_days)} testid="whc-we" />
              <Stat label={t('working_hours_calculator.holiday_days_label')} value={String(state.o.holiday_days)} testid="whc-hd" />
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}

function Stat({ label, value, testid, big }: { label: string; value: string; testid: string; big?: boolean }) {
  return (
    <div className="rounded-md border bg-muted/20 px-3 py-3">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`font-mono tabular-nums ${big ? 'text-2xl font-semibold' : 'text-lg'}`} data-testid={testid}>{value}</dd>
    </div>
  );
}
