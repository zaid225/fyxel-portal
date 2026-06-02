// GST Calculator (india.gst_calculator).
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

const RATES = [0, 0.25, 3, 5, 12, 18, 28];

export interface GstCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GstCalculatorPage({ category, tool }: GstCalculatorPageProps) {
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
  const [amount, setAmount] = useState('10000');
  const [rate, setRate] = useState('18');
  const [mode, setMode] = useState<'exclusive' | 'inclusive'>('exclusive');
  const [state, setState] = useState<S>(I);
  const valid = Number(amount) >= 0 && Number(rate) >= 0;
  async function run() {
    if (!valid) return;
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.gst_calculator', toolSlug: slug,
      inputs: { amount: Number(amount), rate: Number(rate), mode } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="gst-amt">{t('gst_calculator.amount_label')}</Label>
              <Input id="gst-amt" data-testid="gst-amt" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="gst-rate">{t('gst_calculator.rate_label')}</Label>
              <Select value={rate} onValueChange={setRate}>
                <SelectTrigger id="gst-rate" data-testid="gst-rate"><SelectValue /></SelectTrigger>
                <SelectContent>{RATES.map((r) => <SelectItem key={r} value={String(r)}>{r}%</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="gst-mode">{t('gst_calculator.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as 'exclusive' | 'inclusive')}>
                <SelectTrigger id="gst-mode" data-testid="gst-mode"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="exclusive">{t('gst_calculator.mode_options.exclusive')}</SelectItem>
                  <SelectItem value="inclusive">{t('gst_calculator.mode_options.inclusive')}</SelectItem>
                </SelectContent>
              </Select></div>
          </div>
          <Button onClick={run} disabled={!valid || state.status === 'running'} size="lg" className="gap-2" data-testid="gst-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.o ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Stat label={t('gst_calculator.net_label')} value={inr(state.o.net_amount)} testid="gst-net" />
              <Stat label={t('gst_calculator.gst_label')} value={inr(state.o.gst_amount)} testid="gst-gst" />
              <Stat label={t('gst_calculator.gross_label')} value={inr(state.o.gross_amount)} testid="gst-gross" big />
              <Stat label="CGST" value={inr(state.o.cgst)} testid="gst-cgst" />
              <Stat label="SGST" value={inr(state.o.sgst)} testid="gst-sgst" />
              <Stat label="IGST" value={inr(state.o.igst)} testid="gst-igst" />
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
