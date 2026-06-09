// Href Extractor (networking.href_extractor).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Ref { href: string; absolute: boolean; protocol: string }
interface S { status: 'idle' | 'running' | 'success' | 'error'; refs: Ref[]; output: string; em: string | null; }
const I: S = { status: 'idle', refs: [], output: '', em: null };

export interface HrefExtractorPageProps { category: PublicCategory; tool: PublicTool; }
export default function HrefExtractorPage({ category, tool }: HrefExtractorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<a href="/about">About</a>\n<a href="https://example.com">External</a>\n<a href="mailto:a@b.c">Email</a>');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await networkingRunner.run({ toolId: 'networking.href_extractor', toolSlug: slug, inputs: { html } });
    if (r.ok) { const o = r.outputs as Record<string, unknown>; setState({ status: 'success', refs: Array.isArray(o.refs) ? o.refs as Ref[] : [], output: String(o.output ?? ''), em: null }); }
    else setState({ ...I, status: 'error', em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="he-html">{t('href_extractor.html_label')}</Label>
          <Textarea id="he-html" data-testid="he-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-sm" />
          <Button onClick={run} disabled={!html || state.status === 'running'} size="lg" className="gap-2" data-testid="he-run"><Play className="h-4 w-4" />{t('href_extractor.extract_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">{t('href_extractor.found_chip', { n: state.refs.length })}</p>
            <ul className="space-y-1 max-h-96 overflow-auto rounded-md border bg-muted/20 p-3" data-testid="he-refs">
              {state.refs.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-sm font-mono">
                  <Badge variant="outline" className="text-[10px]">{r.protocol}</Badge>
                  <span className="truncate">{r.href}</span>
                </li>
              ))}
            </ul>
            {state.output ? <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button> : null}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
