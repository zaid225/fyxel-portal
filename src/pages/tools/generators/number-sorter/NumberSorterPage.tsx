// Number Sorter (generators.number_sorter).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface NumberSorterPageProps { category: PublicCategory; tool: PublicTool; }
export default function NumberSorterPage({ category, tool }: NumberSorterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; stats: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', output: '', stats: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [numbers, setNumbers] = useState('42, 7, 99, 13, 21, 7, 56');
  const [order, setOrder] = useState('asc');
  const [dedupe, setDedupe] = useState(false);
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.number_sorter', toolSlug: slug, inputs: { numbers, order, dedupe } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', output: typeof o.output === 'string' ? o.output : '', stats: o, ec: null, em: null });
    } else setState({ ...I, status: 'error', output: '', stats: null, ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ns-nums">{t('number_sorter.numbers_label')}</Label>
            <Textarea id="ns-nums" data-testid="ns-nums" rows={6} value={numbers} onChange={(e) => setNumbers(e.target.value)} className="font-mono text-sm" />
            <p className="text-xs text-muted-foreground">{t('number_sorter.numbers_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="ns-order">{t('number_sorter.order_label')}</Label>
              <Select value={order} onValueChange={setOrder}>
                <SelectTrigger id="ns-order" data-testid="ns-order"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">{t('number_sorter.order_asc')}</SelectItem>
                  <SelectItem value="desc">{t('number_sorter.order_desc')}</SelectItem>
                </SelectContent>
              </Select></div>
            <div className="flex items-center gap-2 pt-7"><Checkbox id="ns-dedupe" data-testid="ns-dedupe" checked={dedupe} onCheckedChange={(c) => setDedupe(c === true)} /><Label htmlFor="ns-dedupe">{t('number_sorter.dedupe_label')}</Label></div>
          </div>
          <Button onClick={run} disabled={!numbers || state.status === 'running'} size="lg" className="gap-2" data-testid="ns-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.output ? (<>
            <pre className="rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="ns-output">{state.output}</pre>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
              {state.stats ? (<div className="flex gap-3 text-xs text-muted-foreground">
                <span data-testid="ns-count">{t('number_sorter.count_chip', { n: state.stats.count })}</span>
                <span data-testid="ns-sum">Sum: {String(state.stats.sum)}</span>
                <span data-testid="ns-mean">Mean: {typeof state.stats.mean === 'number' ? state.stats.mean.toFixed(2) : '—'}</span>
              </div>) : null}
            </div>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
