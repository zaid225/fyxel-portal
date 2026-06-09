// Number to Words — Indian (india.number_to_words).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface NumberToWordsPageProps { category: PublicCategory; tool: PublicTool; }
export default function NumberToWordsPage({ category, tool }: NumberToWordsPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; words: string | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', words: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [amount, setAmount] = useState('123456.50');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!amount) return;
    setState({ ...I, status: 'running' });
    const r = await indiaRunner.run({ toolId: 'india.number_to_words', toolSlug: slug, inputs: { amount } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', words: typeof o.words === 'string' ? o.words : null, ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() {
    if (!state.words) return;
    try { await navigator.clipboard.writeText(state.words); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ntw-amt">{t('number_to_words.amount_label')}</Label>
            <Input id="ntw-amt" data-testid="ntw-amt" type="text" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('number_to_words.amount_help')}</p>
          </div>
          <Button onClick={run} disabled={!amount || state.status === 'running'} size="lg" className="gap-2" data-testid="ntw-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.words ? (<>
            <p className="rounded-md border bg-muted/20 p-4 text-lg" data-testid="ntw-words">{state.words}</p>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2" data-testid="ntw-copy"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
