// Website Analyzer (seo.website_analyzer) — CLIENT-SIDE, paste HTML.
//
// Reworked from a server-bound proxy stub to a 100% client-side SEO audit
// against pasted HTML. Runs 17 checks via DOMParser. No backend required.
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

interface CheckRow { id: string; label: string; status: 'pass' | 'fail' | 'warn'; detail?: string }

export interface WebsiteAnalyzerPageProps { category: PublicCategory; tool: PublicTool; }
export default function WebsiteAnalyzerPage({ category, tool }: WebsiteAnalyzerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width,initial-scale=1">\n  <title>Fyxel — All your converters in one place</title>\n  <meta name="description" content="A converter platform. Files, text, code, color — all in your browser.">\n  <link rel="canonical" href="https://fyxel.com">\n  <meta property="og:title" content="Fyxel">\n  <meta property="og:description" content="A converter platform.">\n  <meta property="og:image" content="/og.png">\n</head>\n<body>\n  <h1>Fyxel</h1>\n  <p>Type the URL or paste your page source above.</p>\n</body>\n</html>');
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!html.trim()) return;
    setState({ ...I, status: 'running' });
    const r = await seoRunner.run({ toolId: 'seo.website_analyzer', toolSlug: slug, inputs: { html } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const checks = state.o?.checks as CheckRow[] | undefined;
  const score = state.o?.score as number | undefined;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="wa-html">{t('website_analyzer.html_label')}</Label>
            <Textarea id="wa-html" data-testid="wa-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="resize-y font-mono text-xs" spellCheck={false} />
            <p className="text-xs text-muted-foreground">{t('website_analyzer.html_help')}</p>
          </div>
          <Button onClick={run} disabled={!html.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="wa-run"><Play className="h-4 w-4" />{t('website_analyzer.analyze_cta')}</Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}

      {state.o ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('website_analyzer.results_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {score !== undefined ? (
              <div className="flex items-center gap-4 rounded-md border bg-muted/20 p-4">
                <div>
                  <p className="font-mono text-5xl font-bold tabular-nums" data-testid="wa-score">{score}</p>
                  <p className="text-xs text-muted-foreground">{t('lighthouse_lite.score_suffix')}</p>
                </div>
                <div className="flex-1 text-sm">
                  <p><span className="text-emerald-600 font-semibold">{String(state.o.pass_count ?? 0)}</span> pass · <span className="text-amber-600 font-semibold">{String(state.o.warn_count ?? 0)}</span> warn · <span className="text-destructive font-semibold">{String(state.o.fail_count ?? 0)}</span> fail</p>
                  <p className="text-xs text-muted-foreground">{String(state.o.word_count ?? 0)} words · {Math.round(Number(state.o.html_bytes ?? 0) / 1024)} KB of HTML</p>
                </div>
              </div>
            ) : null}
            {state.o.title ? (
              <div className="rounded-md border bg-muted/20 p-3 text-sm">
                <p className="text-xs font-semibold uppercase text-muted-foreground">{t('website_analyzer.title_label')}</p>
                <p className="mt-1 font-mono" data-testid="wa-title">{state.o.title as string}</p>
                {state.o.description ? <p className="mt-2 text-xs text-muted-foreground" data-testid="wa-description">{state.o.description as string}</p> : null}
              </div>
            ) : null}
            <ul className="space-y-1.5" data-testid="wa-checks">
              {(checks ?? []).map((c) => (
                <li key={c.id} className="flex items-start gap-2 rounded-md border bg-muted/10 px-3 py-2 text-sm">
                  {c.status === 'pass' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    : c.status === 'fail' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                    : <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />}
                  <div className="flex-1">
                    <p className="font-medium">{c.label}</p>
                    {c.detail ? <p className="text-xs text-muted-foreground break-words">{c.detail}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
