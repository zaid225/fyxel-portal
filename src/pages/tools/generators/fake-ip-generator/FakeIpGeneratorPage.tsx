// Fake IP Generator (generators.fake_ip_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface FakeIpGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FakeIpGeneratorPage({ category, tool }: FakeIpGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; ips: string[]; ec: string | null; em: string | null; }
const I: S = { status: 'idle', ips: [], ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [version, setVersion] = useState('v4');
  const [count, setCount] = useState('5');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.fake_ip_generator', toolSlug: slug, inputs: { version, count: Number(count) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', ips: Array.isArray(o.ips) ? o.ips as string[] : [], ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="fip-v">{t('fake_ip_generator.version_label')}</Label>
              <Select value={version} onValueChange={setVersion}>
                <SelectTrigger id="fip-v" data-testid="fip-v"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="v4">IPv4</SelectItem><SelectItem value="v6">IPv6</SelectItem></SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="fip-c">{t('fake_ip_generator.count_label')}</Label>
              <Input id="fip-c" data-testid="fip-c" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="fip-run"><RefreshCw className="h-4 w-4" />{t('fake_ip_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.ips.length > 0 ? (
            <ul className="space-y-1 rounded-md border bg-muted/20 p-3" data-testid="fip-list">
              {state.ips.map((ip, i) => (<li key={i} className="flex items-center justify-between gap-2 font-mono text-sm"><span>{ip}</span><Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" aria-label={t('shell.copy_output')} onClick={() => copy(ip)}><Copy className="h-3.5 w-3.5" aria-hidden="true" /></Button></li>))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
