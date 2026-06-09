// Fake Address Generator (generators.fake_address_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface FakeAddressGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FakeAddressGeneratorPage({ category, tool }: FakeAddressGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; addr: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', addr: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.fake_address_generator', toolSlug: slug, inputs: {} });
    if (r.ok) setState({ status: 'success', addr: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Alert><AlertTitle className="text-sm">{t('fake_address_generator.disclaimer_title')}</AlertTitle><AlertDescription className="text-xs">{t('fake_address_generator.disclaimer_body')}</AlertDescription></Alert>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="fa-run"><RefreshCw className="h-4 w-4" />{t('fake_address_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.addr ? (<>
            <pre className="rounded-md border bg-muted/20 p-4 font-sans text-sm whitespace-pre-wrap" data-testid="fa-out">{String(state.addr.full ?? '')}</pre>
            <Button variant="outline" size="sm" onClick={() => copy(String(state.addr!.full ?? ''))} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
