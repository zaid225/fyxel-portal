// India Income Tax Estimator (india.income_tax_estimator) — FY 2025-26.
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
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface IncomeTaxEstimatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function IncomeTaxEstimatorPage({ category, tool }: IncomeTaxEstimatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface Brk { from: number; to: number; rate_pct: number; tax: number }
interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function inr(n: unknown): string {
  if (typeof n !== 'number') return '—';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [grossIncome, setGrossIncome] = useState('1200000');
  const [regime, setRegime] = useState<'new' | 'old'>('new');
  const [d80c, setD80c] = useState('0');
  const [d80d, setD80d] = useState('0');
  const [hra, setHra] = useState('0');
  const [other, setOther] = useState('0');
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!grossIncome) return;
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({
      toolId: 'india.income_tax_estimator', toolSlug: slug,
      inputs: {
        gross_income: Number(grossIncome), regime,
        deductions_80c: Number(d80c) || 0, deductions_80d: Number(d80d) || 0,
        hra_exempt: Number(hra) || 0, other_deductions: Number(other) || 0,
      },
    });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const breakdown = state.o?.slab_breakdown as Brk[] | undefined;
  const isOldRegime = regime === 'old';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ite-income">{t('income_tax_estimator.gross_label')}</Label>
              <Input id="ite-income" data-testid="ite-income" type="number" min={0} value={grossIncome} onChange={(e) => setGrossIncome(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ite-regime">{t('income_tax_estimator.regime_label')}</Label>
              <Select value={regime} onValueChange={(v) => setRegime(v as 'new' | 'old')}>
                <SelectTrigger id="ite-regime" data-testid="ite-regime"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">{t('income_tax_estimator.regime_new')}</SelectItem>
                  <SelectItem value="old">{t('income_tax_estimator.regime_old')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {isOldRegime ? (
            <div className="space-y-3 rounded-md border bg-muted/20 p-3">
              <p className="text-sm font-semibold">{t('income_tax_estimator.deductions_heading')}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label htmlFor="ite-80c" className="text-xs">{t('income_tax_estimator.d80c_label')}</Label>
                  <Input id="ite-80c" data-testid="ite-80c" type="number" min={0} max={150000} value={d80c} onChange={(e) => setD80c(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ite-80d" className="text-xs">{t('income_tax_estimator.d80d_label')}</Label>
                  <Input id="ite-80d" data-testid="ite-80d" type="number" min={0} max={75000} value={d80d} onChange={(e) => setD80d(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ite-hra" className="text-xs">{t('income_tax_estimator.hra_label')}</Label>
                  <Input id="ite-hra" data-testid="ite-hra" type="number" min={0} value={hra} onChange={(e) => setHra(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ite-other" className="text-xs">{t('income_tax_estimator.other_label')}</Label>
                  <Input id="ite-other" data-testid="ite-other" type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} />
                </div>
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t('income_tax_estimator.new_regime_note')}</p>
          )}

          <Button onClick={run} disabled={!grossIncome || state.status === 'running'} size="lg" className="gap-2" data-testid="ite-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('income_tax_estimator.calculate_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.o ? (
            <>
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <Stat label={t('income_tax_estimator.total_tax_label')} value={inr(state.o.total_tax)} testid="ite-total" big />
                <Stat label={t('income_tax_estimator.in_hand_annual_label')} value={inr(state.o.in_hand_annual)} testid="ite-annual" big />
                <Stat label={t('income_tax_estimator.in_hand_monthly_label')} value={inr(state.o.in_hand_monthly)} testid="ite-monthly" big />
                <Stat label={t('income_tax_estimator.taxable_label')} value={inr(state.o.taxable_income)} testid="ite-taxable" />
                <Stat label={t('income_tax_estimator.deductions_label')} value={inr(state.o.total_deductions)} testid="ite-deductions" />
                <Stat label={t('income_tax_estimator.effective_rate_label')} value={`${state.o.effective_tax_rate_pct ?? 0}%`} testid="ite-effective" />
                <Stat label={t('income_tax_estimator.slab_tax_label')} value={inr(state.o.slab_tax)} testid="ite-slab" />
                <Stat label={t('income_tax_estimator.rebate_label')} value={inr(state.o.rebate_87a)} testid="ite-rebate" />
                <Stat label={t('income_tax_estimator.surcharge_label')} value={`${inr(state.o.surcharge)} (${state.o.surcharge_rate_pct ?? 0}%)`} testid="ite-surcharge" />
                <Stat label={t('income_tax_estimator.cess_label')} value={inr(state.o.health_education_cess)} testid="ite-cess" />
              </dl>

              {breakdown && breakdown.length > 0 ? (
                <div className="rounded-md border" data-testid="ite-breakdown">
                  <p className="border-b bg-muted/40 px-3 py-2 text-xs font-semibold uppercase">{t('income_tax_estimator.breakdown_heading')}</p>
                  <table className="w-full text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr><th className="px-3 py-1 text-left">{t('income_tax_estimator.from_label')}</th><th className="px-3 py-1 text-left">{t('income_tax_estimator.to_label')}</th><th className="px-3 py-1 text-left">{t('income_tax_estimator.rate_label')}</th><th className="px-3 py-1 text-right">{t('income_tax_estimator.tax_label')}</th></tr>
                    </thead>
                    <tbody>
                      {breakdown.map((b, i) => (
                        <tr key={i} className="border-t font-mono">
                          <td className="px-3 py-1">{inr(b.from)}</td>
                          <td className="px-3 py-1">{Number.isFinite(b.to) ? inr(b.to) : '∞'}</td>
                          <td className="px-3 py-1">{b.rate_pct}%</td>
                          <td className="px-3 py-1 text-right">{inr(b.tax)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <p className="text-xs text-muted-foreground">{t('income_tax_estimator.fy_note', { fy: state.o.fy as string })}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, testid, big }: { label: string; value: string; testid: string; big?: boolean }) {
  return (
    <div className="rounded-md border bg-muted/20 px-3 py-3">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`font-mono tabular-nums ${big ? 'text-2xl font-semibold' : 'text-base'}`} data-testid={testid}>{value}</dd>
    </div>
  );
}
