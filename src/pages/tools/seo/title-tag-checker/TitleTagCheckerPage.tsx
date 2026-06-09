// Title Tag Checker (seo.title_tag_checker) — client-side, paste HTML.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle, AlertCircle, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Finding { field: string; status: 'ok' | 'warn' | 'error'; message: string }

export interface TitleTagCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function TitleTagCheckerPage({ category, tool }: TitleTagCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<head>\n  <title>Your page title goes here</title>\n  <meta name="description" content="A page description that explains what the page is about.">\n  <link rel="canonical" href="https://example.com/page">\n  <meta property="og:title" content="OG title">\n</head>');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await seoRunner.run({ toolId: 'seo.title_tag_checker', toolSlug: slug, inputs: { html } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const findings = state.o?.findings as Finding[] | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ttc-html">{t('title_tag_checker.html_label')}</Label>
            <Textarea id="ttc-html" data-testid="ttc-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="resize-y font-mono text-xs" spellCheck={false} />
          </div>
          <Button onClick={run} disabled={!html.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="ttc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <dl className="space-y-1 text-sm">
              <Row label={t('title_tag_checker.title_field')} value={state.o.title as string} />
              <Row label={t('title_tag_checker.description_field')} value={state.o.description as string} />
              <Row label="og:title" value={state.o.og_title as string} />
              <Row label="twitter:title" value={state.o.twitter_title as string} />
              <Row label={t('title_tag_checker.canonical_field')} value={state.o.canonical as string} />
            </dl>
            <ul className="space-y-1" data-testid="ttc-findings">
              {(findings ?? []).map((f, i) => (
                <li key={i} className="flex items-start gap-2 rounded-md border bg-muted/10 px-3 py-2 text-sm">
                  {f.status === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    : f.status === 'warn' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
                  <div><p className="font-medium font-mono text-xs">{f.field}</p><p className="text-xs text-muted-foreground">{f.message}</p></div>
                </li>
              ))}
            </ul>
          </CardContent></Card>
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-2 border-b pb-1 last:border-0">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="break-all font-mono text-xs">{value || <span className="text-muted-foreground italic">(none)</span>}</dd>
    </div>
  );
}
