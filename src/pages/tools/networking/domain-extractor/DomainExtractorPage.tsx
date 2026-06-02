// Domain Extractor (networking.domain_extractor).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DomainExtractorPageProps { category: PublicCategory; tool: PublicTool; }
export default function DomainExtractorPage({ category, tool }: DomainExtractorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; count: number | null; em: string | null; }
const I: S = { status: 'idle', output: '', count: null, em: null };
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Visit https://nexvert.app and https://github.com/nexvert. Also example.com.');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await networkingRunner.run({ toolId: 'networking.domain_extractor', toolSlug: slug, inputs: { text } });
    if (r.ok) { const o = r.outputs as Record<string, unknown>; setState({ status: 'success', output: String(o.output ?? ''), count: typeof o.count === 'number' ? o.count : null, em: null }); }
    else setState({ ...I, status: 'error', em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="de-text">{t('domain_extractor.text_label')}</Label>
          <Textarea id="de-text" data-testid="de-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          <Button onClick={run} disabled={!text || state.status === 'running'} size="lg" className="gap-2" data-testid="de-run"><Play className="h-4 w-4" />{t('domain_extractor.extract_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground" data-testid="de-count">{t('domain_extractor.found_chip', { n: state.count })}</p>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="de-output">{state.output || t('domain_extractor.none_found')}</pre>
            {state.output ? <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button> : null}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
