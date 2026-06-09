// EMI Calculator (india.emi_calculator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface EmiCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function EmiCalculatorPage({ category, tool }: EmiCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function inr(n: unknown): string {
  if (typeof n !== 'number') return '—';
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [principal, setPrincipal] = useState('1000000');
  const [annualRate, setAnnualRate] = useState('8.5');
  const [tenureMonths, setTenureMonths] = useState('240');
  const [state, setState] = useState<S>(I);
  const valid = Number(principal) > 0 && Number(annualRate) >= 0 && Number(tenureMonths) > 0;
  async function run() {
    if (!valid) return;
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.emi_calculator', toolSlug: slug,
      inputs: { principal: Number(principal), annual_rate: Number(annualRate), tenure_months: Number(tenureMonths) } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="emi-p">{t('emi_calculator.principal_label')}</Label>
              <Input id="emi-p" data-testid="emi-p" type="number" min={0} value={principal} onChange={(e) => setPrincipal(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="emi-r">{t('emi_calculator.rate_label')}</Label>
              <Input id="emi-r" data-testid="emi-r" type="number" min={0} max={100} step={0.1} value={annualRate} onChange={(e) => setAnnualRate(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="emi-t">{t('emi_calculator.tenure_label')}</Label>
              <Input id="emi-t" data-testid="emi-t" type="number" min={1} value={tenureMonths} onChange={(e) => setTenureMonths(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={!valid || state.status === 'running'} size="lg" className="gap-2" data-testid="emi-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.o ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label={t('emi_calculator.emi_label')} value={inr(state.o.emi)} testid="emi-out" big />
              <Stat label={t('emi_calculator.total_label')} value={inr(state.o.total_payment)} testid="emi-total" />
              <Stat label={t('emi_calculator.interest_label')} value={inr(state.o.total_interest)} testid="emi-interest" />
              <Stat label={t('emi_calculator.interest_pct_label')} value={`${state.o.interest_pct_of_total ?? 0}%`} testid="emi-intpct" />
            </dl>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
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
