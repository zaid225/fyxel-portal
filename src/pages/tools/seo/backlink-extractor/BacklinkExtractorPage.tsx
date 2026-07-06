// Backlink Extractor (seo.backlink_extractor) — client-side, paste HTML.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Link { href: string; text: string; domain: string; nofollow: boolean; sponsored: boolean; ugc: boolean }

export interface BacklinkExtractorPageProps { category: PublicCategory; tool: PublicTool; }
export default function BacklinkExtractorPage({ category, tool }: BacklinkExtractorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<body>\n  <a href="https://nytimes.com">News</a>\n  <a href="https://example.com" rel="nofollow">Example</a>\n  <a href="https://github.com/user" rel="sponsored">Sponsored</a>\n  <a href="/internal-page">Internal</a>\n</body>');
  const [source, setSource] = useState('');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await seoRunner.run({ toolId: 'seo.backlink_extractor', toolSlug: slug, inputs: { html, source_domain: source } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const links = (out?.links as Link[] | undefined) ?? [];
  const topDomains = (out?.top_domains as Array<{ domain: string; count: number }> | undefined) ?? [];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="be-html">{t('backlink_extractor.html_label')}</Label>
          <Textarea id="be-html" data-testid="be-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" />
          <Label htmlFor="be-src">{t('backlink_extractor.source_label')}</Label>
          <Input id="be-src" data-testid="be-src" value={source} onChange={(e) => setSource(e.target.value)} placeholder="app.fyxel.com" />
          <p className="text-xs text-muted-foreground">{t('backlink_extractor.source_help')}</p>
          <Button onClick={run} disabled={!html.trim()} size="lg" className="gap-2" data-testid="be-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Badge>{t('backlink_extractor.total_chip', { n: out.total })}</Badge>
              <Badge variant="outline">{out.unique_domains as number} unique domains</Badge>
              <Badge variant="outline">{out.follow as number} follow</Badge>
              <Badge variant="outline">{out.nofollow as number} nofollow</Badge>
              {Number(out.sponsored) > 0 ? <Badge variant="outline">{out.sponsored as number} sponsored</Badge> : null}
              {Number(out.ugc) > 0 ? <Badge variant="outline">{out.ugc as number} ugc</Badge> : null}
            </div>
            {topDomains.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{t('backlink_extractor.top_domains_heading')}</p>
                <ul className="space-y-0.5 font-mono text-sm" data-testid="be-domains">
                  {topDomains.map((d) => (<li key={d.domain} className="flex justify-between"><span>{d.domain}</span><span className="text-muted-foreground">×{d.count}</span></li>))}
                </ul>
              </div>
            ) : null}
            <ul className="space-y-1 max-h-96 overflow-auto rounded-md border bg-muted/10 p-3" data-testid="be-links">
              {links.map((l, i) => (
                <li key={i} className="text-sm">
                  <div className="flex items-center gap-2">
                    {l.nofollow ? <Badge variant="outline" className="text-[10px]">nofollow</Badge> : null}
                    {l.sponsored ? <Badge variant="outline" className="text-[10px]">sponsored</Badge> : null}
                    {l.ugc ? <Badge variant="outline" className="text-[10px]">ugc</Badge> : null}
                    <span className="font-mono text-xs text-muted-foreground">{l.domain}</span>
                  </div>
                  <p className="break-all font-mono text-xs">{l.href}</p>
                </li>
              ))}
            </ul>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
