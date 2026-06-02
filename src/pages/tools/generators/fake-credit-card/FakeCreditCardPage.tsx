// Fake Credit Card (generators.fake_credit_card).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const BRANDS = ['visa', 'mastercard', 'amex', 'discover', 'jcb', 'rupay'];

export interface FakeCreditCardPageProps { category: PublicCategory; tool: PublicTool; }
export default function FakeCreditCardPage({ category, tool }: FakeCreditCardPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; card: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', card: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [brand, setBrand] = useState('visa');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.fake_credit_card', toolSlug: slug, inputs: { brand } });
    if (r.ok) setState({ status: 'success', card: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="fcc-b">{t('fake_credit_card.brand_label')}</Label>
            <Select value={brand} onValueChange={setBrand}>
              <SelectTrigger id="fcc-b" data-testid="fcc-b"><SelectValue /></SelectTrigger>
              <SelectContent>{BRANDS.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
            </Select></div>
          <Alert><AlertTitle className="text-sm">{t('fake_credit_card.disclaimer_title')}</AlertTitle><AlertDescription className="text-xs">{t('fake_credit_card.disclaimer_body')}</AlertDescription></Alert>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="fcc-run"><RefreshCw className="h-4 w-4" />{t('fake_credit_card.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.card ? (
            <div className="space-y-3 rounded-md border bg-gradient-to-br from-primary/10 to-primary/5 p-6">
              <p className="text-xs uppercase text-muted-foreground">{state.card.brand as string}</p>
              <p className="font-mono text-2xl tracking-widest" data-testid="fcc-num">{state.card.formatted as string}</p>
              <div className="flex justify-between text-sm">
                <div><span className="text-xs uppercase text-muted-foreground">{t('fake_credit_card.expires_label')}</span><br/><span className="font-mono" data-testid="fcc-exp">{state.card.expires as string}</span></div>
                <div><span className="text-xs uppercase text-muted-foreground">CVV</span><br/><span className="font-mono" data-testid="fcc-cvv">{state.card.cvv as string}</span></div>
                <Button variant="outline" size="sm" onClick={() => copy(state.card!.number as string)} className="gap-1.5"><Copy className="h-3.5 w-3.5" />{t('shell.copy_output')}</Button>
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
