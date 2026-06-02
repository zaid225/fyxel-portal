// Email Extractor (networking.email_extractor).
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

export interface EmailExtractorPageProps { category: PublicCategory; tool: PublicTool; }
export default function EmailExtractorPage({ category, tool }: EmailExtractorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; count: number | null; uniqueCount: number | null; byDomain: Record<string, string[]> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', output: '', count: null, uniqueCount: null, byDomain: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Contact us at hello@example.com or support@example.com. Sales: sales@nexvert.app.');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await networkingRunner.run({ toolId: 'networking.email_extractor', toolSlug: slug, inputs: { text } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', output: String(o.output ?? ''), count: typeof o.count === 'number' ? o.count : null, uniqueCount: typeof o.unique_count === 'number' ? o.unique_count : null, byDomain: o.by_domain as Record<string, string[]> ?? null, ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ee-text">{t('email_extractor.text_label')}</Label>
            <Textarea id="ee-text" data-testid="ee-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <Button onClick={run} disabled={!text || state.status === 'running'} size="lg" className="gap-2" data-testid="ee-run"><Play className="h-4 w-4" />{t('email_extractor.extract_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-3 text-sm text-muted-foreground">
              <span data-testid="ee-count">{t('email_extractor.found_chip', { total: state.count, unique: state.uniqueCount })}</span>
            </div>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="ee-output">{state.output || t('email_extractor.none_found')}</pre>
            {state.output ? <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button> : null}
            {state.byDomain && Object.keys(state.byDomain).length > 0 ? (
              <div className="rounded-md border bg-muted/10 p-3">
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{t('email_extractor.by_domain_heading')}</p>
                <ul className="space-y-0.5 text-sm font-mono" data-testid="ee-domains">
                  {Object.entries(state.byDomain).map(([d, list]) => (
                    <li key={d}>{d} <span className="text-muted-foreground">({list.length})</span></li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
