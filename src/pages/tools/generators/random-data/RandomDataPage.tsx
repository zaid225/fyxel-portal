// Random Data Generator (generators.random_data).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RandomDataPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomDataPage({ category, tool }: RandomDataPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; rows: Array<Record<string, unknown>>; json: string; ec: string | null; em: string | null; }
const I: S = { status: 'idle', rows: [], json: '', ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('10');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.random_data', toolSlug: slug, inputs: { count: Number(count) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', rows: Array.isArray(o.rows) ? o.rows as Array<Record<string, unknown>> : [], json: String(o.output ?? ''), ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.json); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const cols = state.rows[0] ? Object.keys(state.rows[0]) : [];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="rd-c">{t('random_data.count_label')}</Label>
            <Input id="rd-c" data-testid="rd-c" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="rd-run"><RefreshCw className="h-4 w-4" />{t('random_data.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.rows.length > 0 ? (<>
            <div className="max-h-96 overflow-auto rounded-md border" data-testid="rd-table">
              <table className="w-full text-xs">
                <thead className="bg-muted/40"><tr>{cols.map((c) => <th key={c} className="px-2 py-1 text-left font-semibold">{c}</th>)}</tr></thead>
                <tbody>{state.rows.map((row, i) => (<tr key={i} className="border-t">{cols.map((c) => <td key={c} className="truncate px-2 py-1 font-mono">{String(row[c] ?? '')}</td>)}</tr>))}</tbody>
              </table>
            </div>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('random_data.copy_json')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
