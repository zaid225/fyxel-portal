// SEO Content Checker (seo.seo_content_checker) — client-side.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, X } from 'lucide-react';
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

export interface SeoContentCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function SeoContentCheckerPage({ category, tool }: SeoContentCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<html lang="en"><head><title>Best SEO checker tool</title><meta name="description" content="Audit your SEO content against a target keyword instantly."></head><body><h1>Best SEO checker tool</h1><p>Use this SEO checker to audit your content for keyword density, title, headings, and image alt coverage.</p></body></html>');
  const [keyword, setKeyword] = useState('seo checker');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await seoRunner.run({ toolId: 'seo.seo_content_checker', toolSlug: slug, inputs: { html, keyword } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="scc-html">{t('seo_content_checker.html_label')}</Label>
          <Textarea id="scc-html" data-testid="scc-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" />
          <Label htmlFor="scc-kw">{t('seo_content_checker.keyword_label')}</Label>
          <Input id="scc-kw" data-testid="scc-kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="target keyword" />
          <Button onClick={run} disabled={!html.trim()} size="lg" className="gap-2" data-testid="scc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 rounded-md border bg-muted/20 p-4">
              <p className="font-mono text-5xl font-bold tabular-nums" data-testid="scc-score">{String(out.score)}</p>
              <p className="text-xs text-muted-foreground">/ 100</p>
            </div>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Stat label={t('seo_content_checker.word_count')} value={String(out.word_count)} testid="scc-words" />
              <Stat label={t('seo_content_checker.alt_coverage')} value={`${out.alt_coverage_pct}%`} testid="scc-alt" />
              <Stat label="H1" value={String(out.h1_count)} testid="scc-h1" />
              <Stat label="H2" value={String(out.h2_count)} testid="scc-h2" />
              <Stat label={t('seo_content_checker.keyword_count')} value={String(out.keyword_count)} testid="scc-kw-count" />
              <Stat label={t('seo_content_checker.density')} value={`${out.keyword_density_pct}%`} testid="scc-density" />
            </dl>
            <div className="space-y-1">
              <Sig present={Boolean(out.keyword_in_title)} label={t('seo_content_checker.kw_in_title')} testid="scc-in-title" />
              <Sig present={Boolean(out.keyword_in_description)} label={t('seo_content_checker.kw_in_desc')} testid="scc-in-desc" />
              <Sig present={Boolean(out.keyword_in_h1)} label={t('seo_content_checker.kw_in_h1')} testid="scc-in-h1" />
              <Sig present={Boolean(out.keyword_in_first_100)} label={t('seo_content_checker.kw_in_first_100')} testid="scc-in-100" />
            </div>
            {out.title || out.description ? (
              <div className="rounded-md border bg-muted/10 p-3 text-sm">
                {out.title ? <p className="font-semibold" data-testid="scc-title">{out.title as string}</p> : null}
                {out.description ? <p className="text-xs text-muted-foreground" data-testid="scc-desc">{out.description as string}</p> : null}
              </div>
            ) : null}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
function Stat({ label, value, testid }: { label: string; value: string; testid: string }) {
  return (<div className="rounded-md border bg-muted/10 px-3 py-2"><dt className="text-xs uppercase text-muted-foreground">{label}</dt><dd className="font-mono tabular-nums" data-testid={testid}>{value}</dd></div>);
}
function Sig({ present, label, testid }: { present: boolean; label: string; testid: string }) {
  return (
    <div className="flex items-center gap-2 text-sm" data-testid={testid}>
      {present ? <Check className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-destructive" />}
      <span>{label}</span>
      {!present ? <Badge variant="outline" className="text-[10px]">missing</Badge> : null}
    </div>
  );
}
