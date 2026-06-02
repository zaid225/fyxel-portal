// Random Emoji (generators.random_emoji).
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

const CATEGORIES = ['all', 'faces', 'animals', 'food', 'travel', 'symbols', 'flags', 'sports', 'objects', 'nature'];

export interface RandomEmojiPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomEmojiPage({ category, tool }: RandomEmojiPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; emojis: string[]; ec: string | null; em: string | null; }
const I: S = { status: 'idle', emojis: [], ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [cat, setCat] = useState('all');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.random_emoji', toolSlug: slug, inputs: { count: Number(count), category: cat } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', emojis: Array.isArray(o.emojis) ? o.emojis as string[] : [], ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { if (state.emojis.length === 0) return; try { await navigator.clipboard.writeText(state.emojis.join(' ')); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="re-cat">{t('random_emoji.category_label')}</Label>
              <Select value={cat} onValueChange={setCat}>
                <SelectTrigger id="re-cat" data-testid="re-cat"><SelectValue /></SelectTrigger>
                <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{t(`random_emoji.category_options.${c}`)}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="re-count">{t('random_emoji.count_label')}</Label>
              <Input id="re-count" data-testid="re-count" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="re-run"><RefreshCw className="h-4 w-4" />{t('random_emoji.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.emojis.length > 0 ? (<>
            <p className="rounded-md border bg-muted/20 p-6 text-center text-5xl tracking-wider" data-testid="re-output">{state.emojis.join(' ')}</p>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
