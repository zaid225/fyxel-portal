// NanoID Generator (generators.nanoid_generator).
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

const ALPHABETS = ['ModuleSymbolsAlphabet', 'urlsafe', 'numeric', 'lowercase', 'uppercase', 'alphanumeric', 'hex', 'nolookalikes'] as const;

export interface NanoidGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function NanoidGeneratorPage({ category, tool }: NanoidGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; ids: string[]; ec: string | null; em: string | null; }
const I: S = { status: 'idle', ids: [], ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [size, setSize] = useState('21');
  const [count, setCount] = useState('5');
  const [alphabet, setAlphabet] = useState<typeof ALPHABETS[number]>('ModuleSymbolsAlphabet');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.nanoid_generator', toolSlug: slug, inputs: { size: Number(size), count: Number(count), alphabet } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', ids: Array.isArray(o.ids) ? o.ids as string[] : [], ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  async function copyAll() { if (state.ids.length === 0) return; copy(state.ids.join('\n')); }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="ni-size">{t('nanoid_generator.size_label')}</Label>
              <Input id="ni-size" data-testid="ni-size" type="number" min={2} max={256} value={size} onChange={(e) => setSize(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ni-count">{t('nanoid_generator.count_label')}</Label>
              <Input id="ni-count" data-testid="ni-count" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ni-alpha">{t('nanoid_generator.alphabet_label')}</Label>
              <Select value={alphabet} onValueChange={(v) => setAlphabet(v as typeof ALPHABETS[number])}>
                <SelectTrigger id="ni-alpha" data-testid="ni-alpha"><SelectValue /></SelectTrigger>
                <SelectContent>{ALPHABETS.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
              </Select></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="ni-run"><RefreshCw className="h-4 w-4" />{t('nanoid_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.ids.length > 0 ? (<>
            <ul className="space-y-1 rounded-md border bg-muted/20 p-3" data-testid="ni-ids">
              {state.ids.map((id, i) => (<li key={i} className="flex items-center justify-between gap-2 font-mono text-sm"><span className="break-all">{id}</span><Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground" aria-label={t('shell.copy_output')} onClick={() => copy(id)}><Copy className="h-3.5 w-3.5" aria-hidden="true" /></Button></li>))}
            </ul>
            <Button variant="outline" size="sm" onClick={copyAll} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
