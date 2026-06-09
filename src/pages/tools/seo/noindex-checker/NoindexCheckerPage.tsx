// Noindex Checker (seo.noindex_checker) — paste HTML.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface NoindexCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function NoindexCheckerPage({ category, tool }: NoindexCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<head>\n  <meta name="robots" content="index, follow">\n  <title>Indexable page</title>\n</head>');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await seoRunner.run({ toolId: 'seo.noindex_checker', toolSlug: slug, inputs: { html } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const indexable = out?.is_indexable as boolean | undefined;
  const directives = out?.directives as Record<string, boolean> | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="ni-html">{t('noindex_checker.html_label')}</Label>
          <Textarea id="ni-html" data-testid="ni-html" rows={8} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" />
          <Button onClick={run} disabled={!html.trim()} size="lg" className="gap-2" data-testid="ni-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className={`rounded-md border p-3 flex items-center gap-2 ${indexable ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-destructive/40 bg-destructive/10'}`} data-testid="ni-verdict">
              {indexable ? <Check className="h-5 w-5 text-emerald-700" /> : <X className="h-5 w-5 text-destructive" />}
              <span className="text-sm">{String(out.summary)}</span>
            </div>
            {directives ? (
              <div className="flex flex-wrap gap-2" data-testid="ni-directives">
                {Object.entries(directives).map(([k, v]) => (
                  <Badge key={k} variant={v ? 'destructive' : 'outline'} className="font-mono text-xs">{k}: {v ? 'yes' : 'no'}</Badge>
                ))}
              </div>
            ) : null}
            <dl className="space-y-1 text-sm font-mono">
              {out.robots_meta ? <div><dt className="inline text-xs uppercase text-muted-foreground">meta robots:</dt> <dd className="inline">{String(out.robots_meta)}</dd></div> : null}
              {out.googlebot_meta ? <div><dt className="inline text-xs uppercase text-muted-foreground">meta googlebot:</dt> <dd className="inline">{String(out.googlebot_meta)}</dd></div> : null}
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
