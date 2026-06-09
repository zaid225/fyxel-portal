// Fake IBAN Generator (generators.fake_iban_generator).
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

const COUNTRIES = ['GB', 'DE', 'FR', 'ES', 'IT', 'NL', 'BE', 'AT', 'CH', 'PT', 'IE', 'SE', 'NO', 'DK', 'FI', 'PL', 'CZ', 'HU', 'RO', 'GR', 'TR', 'AE', 'SA'];

export interface FakeIbanGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FakeIbanGeneratorPage({ category, tool }: FakeIbanGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; iban: string; formatted: string; ec: string | null; em: string | null; }
const I: S = { status: 'idle', iban: '', formatted: '', ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [country, setCountry] = useState('GB');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.fake_iban_generator', toolSlug: slug, inputs: { country } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', iban: String(o.iban ?? ''), formatted: String(o.formatted ?? ''), ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="fib-c">{t('fake_iban_generator.country_label')}</Label>
            <Select value={country} onValueChange={setCountry}>
              <SelectTrigger id="fib-c" data-testid="fib-c"><SelectValue /></SelectTrigger>
              <SelectContent>{COUNTRIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
            </Select></div>
          <p className="text-xs text-muted-foreground">{t('fake_iban_generator.help')}</p>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="fib-run"><RefreshCw className="h-4 w-4" />{t('fake_iban_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.iban ? (<>
            <p className="rounded-md border bg-muted/20 p-4 text-center font-mono text-2xl tracking-wide" data-testid="fib-out">{state.formatted}</p>
            <Button variant="outline" size="sm" onClick={() => copy(state.iban)} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
