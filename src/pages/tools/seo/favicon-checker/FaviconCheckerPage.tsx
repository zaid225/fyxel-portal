// Favicon Checker (seo.favicon_checker) — paste HTML.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Fav { rel: string; href: string; type: string; sizes: string }

export interface FaviconCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function FaviconCheckerPage({ category, tool }: FaviconCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<head>\n  <link rel="icon" href="/favicon.ico" sizes="any">\n  <link rel="apple-touch-icon" href="/apple-touch-icon.png">\n  <link rel="manifest" href="/manifest.json">\n</head>');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await seoRunner.run({ toolId: 'seo.favicon_checker', toolSlug: slug, inputs: { html } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const favicons = (out?.favicons as Fav[] | undefined) ?? [];
  const findings = (out?.findings as string[] | undefined) ?? [];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="fc-html">{t('favicon_checker.html_label')}</Label>
          <Textarea id="fc-html" data-testid="fc-html" rows={8} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" />
          <Button onClick={run} disabled={!html.trim()} size="lg" className="gap-2" data-testid="fc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge variant={out.has_main ? 'default' : 'outline'}>main</Badge>
              <Badge variant={out.has_apple_touch ? 'default' : 'outline'}>apple-touch</Badge>
              <Badge variant={out.has_mask ? 'default' : 'outline'}>mask</Badge>
              <Badge variant={out.has_manifest ? 'default' : 'outline'}>manifest</Badge>
            </div>
            <ul className="space-y-1" data-testid="fc-list">
              {favicons.map((f, i) => (
                <li key={i} className="rounded-md border bg-muted/10 px-3 py-2 text-sm font-mono">
                  <div className="flex flex-wrap gap-2 items-center">
                    <Badge variant="outline" className="text-[10px]">{f.rel}</Badge>
                    {f.sizes ? <Badge variant="outline" className="text-[10px]">{f.sizes}</Badge> : null}
                    {f.type ? <Badge variant="outline" className="text-[10px]">{f.type}</Badge> : null}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground break-all">{f.href}</p>
                </li>
              ))}
            </ul>
            {findings.length > 0 ? (
              <ul className="space-y-1" data-testid="fc-findings">
                {findings.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{f}</span></li>
                ))}
              </ul>
            ) : <p className="flex items-center gap-2 text-sm text-emerald-700"><Check className="h-4 w-4" />{t('favicon_checker.complete')}</p>}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
