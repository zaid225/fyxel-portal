// Random Picker (generators.random_picker).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RandomPickerPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomPickerPage({ category, tool }: RandomPickerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; ec: string | null; em: string | null; }
const I: S = { status: 'idle', output: '', ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [items, setItems] = useState('Alice\nBob\nCarol\nDave\nEve\nFrank');
  const [count, setCount] = useState('1');
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.random_picker', toolSlug: slug, inputs: { items, count: Number(count), allow_duplicates: allowDuplicates } });
    if (r.ok) setState({ status: 'success', output: String((r.outputs as Record<string, unknown>).output ?? ''), ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="rp-items">{t('random_picker.items_label')}</Label>
            <Textarea id="rp-items" data-testid="rp-items" rows={8} value={items} onChange={(e) => setItems(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('random_picker.items_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rp-count">{t('random_picker.count_label')}</Label>
              <Input id="rp-count" data-testid="rp-count" type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} /></div>
            <div className="flex items-center gap-2 pt-7"><Checkbox id="rp-dup" data-testid="rp-dup" checked={allowDuplicates} onCheckedChange={(c) => setAllowDuplicates(c === true)} /><Label htmlFor="rp-dup">{t('random_picker.dup_label')}</Label></div>
          </div>
          <Button onClick={run} disabled={!items || state.status === 'running'} size="lg" className="gap-2" data-testid="rp-run"><Play className="h-4 w-4" />{t('random_picker.pick_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.output ? (<>
            <pre className="rounded-md border bg-muted/20 p-3 text-lg" data-testid="rp-output">{state.output}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
