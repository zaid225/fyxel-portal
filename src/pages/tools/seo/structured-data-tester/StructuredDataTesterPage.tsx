// Structured Data Tester (seo.structured_data_tester) — client-side.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Code } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Block { format: string; type: string; parsed: unknown; findings: Array<{ level: string; path: string; message: string }> }

export interface StructuredDataTesterPageProps { category: PublicCategory; tool: PublicTool; }
export default function StructuredDataTesterPage({ category, tool }: StructuredDataTesterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<head>\n<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "Article",\n  "headline": "Example article",\n  "author": {"@type": "Person", "name": "Jane Doe"},\n  "datePublished": "2026-06-01"\n}\n</script>\n</head>');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await seoRunner.run({ toolId: 'seo.structured_data_tester', toolSlug: slug, inputs: { html } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const blocks = state.o?.blocks as Block[] | undefined;
  const summary = state.o?.summary as Record<string, number> | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sdt-html">{t('structured_data_tester.html_label')}</Label>
            <Textarea id="sdt-html" data-testid="sdt-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="resize-y font-mono text-xs" spellCheck={false} />
          </div>
          <Button onClick={run} disabled={!html.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="sdt-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {summary ? (
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="secondary">{t('structured_data_tester.total_chip', { n: summary.total })}</Badge>
                <Badge variant="outline">JSON-LD: {summary.jsonld}</Badge>
                <Badge variant="outline">Microdata: {summary.microdata}</Badge>
                <Badge variant="outline">RDFa: {summary.rdfa}</Badge>
                {(summary.errors ?? 0) > 0 ? <Badge variant="destructive">{summary.errors} errors</Badge> : null}
                {(summary.warnings ?? 0) > 0 ? <Badge className="bg-amber-500/20 text-amber-700">{summary.warnings} warns</Badge> : null}
              </div>
            ) : null}
            <ul className="space-y-3" data-testid="sdt-blocks">
              {(blocks ?? []).map((b, i) => (
                <li key={i} className="rounded-md border bg-muted/10 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="font-mono text-sm font-semibold"><Code className="mr-1 inline h-3.5 w-3.5" />{b.type}</p>
                    <Badge variant="outline" className="text-xs">{b.format}</Badge>
                  </div>
                  {b.findings.length > 0 ? (
                    <ul className="mb-2 space-y-0.5 text-xs">
                      {b.findings.map((f, j) => (<li key={j} className={f.level === 'error' ? 'text-destructive' : f.level === 'warning' ? 'text-amber-600' : 'text-muted-foreground'}>{f.level.toUpperCase()} {f.path}: {f.message}</li>))}
                    </ul>
                  ) : <p className="mb-2 text-xs text-emerald-600">{t('structured_data_tester.no_issues')}</p>}
                  <pre className="max-h-40 overflow-auto rounded bg-muted/40 p-2 text-xs">{JSON.stringify(b.parsed, null, 2)}</pre>
                </li>
              ))}
            </ul>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
