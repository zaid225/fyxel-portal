// Random Sentence Generator (generators.random_sentence_generator).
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

export interface RandomSentenceGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomSentenceGeneratorPage({ category, tool }: RandomSentenceGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; ec: string | null; em: string | null; }
const I: S = { status: 'idle', output: '', ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.random_sentence_generator', toolSlug: slug, inputs: { count: Number(count) } });
    if (r.ok) setState({ status: 'success', output: String((r.outputs as Record<string, unknown>).output ?? ''), ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="rs-count">{t('random_sentence_generator.count_label')}</Label>
            <Input id="rs-count" data-testid="rs-count" type="number" min={1} max={50} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="rs-run"><RefreshCw className="h-4 w-4" />{t('random_sentence_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.output ? (<>
            <pre className="rounded-md border bg-muted/20 p-3 font-sans text-sm whitespace-pre-wrap" data-testid="rs-output">{state.output}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
