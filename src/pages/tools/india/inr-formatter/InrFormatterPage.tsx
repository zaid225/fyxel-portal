// INR Formatter (india.inr_formatter) — Lakh/Crore.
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

export interface InrFormatterPageProps { category: PublicCategory; tool: PublicTool; }
export default function InrFormatterPage({ category, tool }: InrFormatterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [amount, setAmount] = useState('1234567.89');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!amount) return;
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.inr_formatter', toolSlug: slug, inputs: { amount } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="inrf-amt">{t('inr_formatter.amount_label')}</Label>
            <Input id="inrf-amt" data-testid="inrf-amt" type="text" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('inr_formatter.amount_help')}</p>
          </div>
          <Button onClick={run} disabled={!amount || state.status === 'running'} size="lg" className="gap-2" data-testid="inrf-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.o ? (
            <dl className="space-y-2">
              <Row label={t('inr_formatter.formatted_label')} value={String(state.o.inr_formatted ?? '')} testid="inrf-formatted" big />
              <Row label={t('inr_formatter.plain_label')} value={String(state.o.plain ?? '')} testid="inrf-plain" />
              <Row label={t('inr_formatter.words_label')} value={String(state.o.lakh_crore_words ?? '')} testid="inrf-words" />
            </dl>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}

function Row({ label, value, testid, big }: { label: string; value: string; testid: string; big?: boolean }) {
  return (
    <div className="flex items-baseline gap-3 border-b pb-2 last:border-0">
      <dt className="w-32 shrink-0 text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`flex-1 font-mono tabular-nums ${big ? 'text-2xl font-semibold' : 'text-sm'}`} data-testid={testid}>{value}</dd>
    </div>
  );
}
