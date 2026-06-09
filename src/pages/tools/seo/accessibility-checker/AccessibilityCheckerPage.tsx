// Accessibility Checker (seo.accessibility_checker) — client-side.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, XCircle, AlertCircle, Info } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Issue { id: string; severity: 'error' | 'warn' | 'info'; rule: string; message: string; count?: number }

export interface AccessibilityCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function AccessibilityCheckerPage({ category, tool }: AccessibilityCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<!doctype html>\n<html lang="en">\n<head><title>Demo</title></head>\n<body>\n  <img src="x.png">\n  <button onclick="go()">Go</button>\n  <input type="text" name="email">\n  <h1>Hello</h1>\n  <h3>Skipped h2</h3>\n</body>\n</html>');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await seoRunner.run({ toolId: 'seo.accessibility_checker', toolSlug: slug, inputs: { html } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const issues = state.o?.issues as Issue[] | undefined;
  const summary = state.o?.summary as Record<string, number> | undefined;
  const score = state.o?.score as number | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ac-html">{t('accessibility_checker.html_label')}</Label>
            <Textarea id="ac-html" data-testid="ac-html" rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="resize-y font-mono text-xs" spellCheck={false} />
            <p className="text-xs text-muted-foreground">{t('accessibility_checker.html_help')}</p>
          </div>
          <Button onClick={run} disabled={!html.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="ac-run"><Play className="h-4 w-4" />{t('accessibility_checker.audit_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('accessibility_checker.results_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {score !== undefined ? (
              <div className="flex items-center gap-4 rounded-md border bg-muted/20 p-4">
                <p className="font-mono text-5xl font-bold tabular-nums" data-testid="ac-score">{score}</p>
                <div className="flex-1 text-sm">
                  <p>{summary ? <>
                    <span className="text-destructive font-semibold">{summary.errors}</span> errors · <span className="text-amber-600 font-semibold">{summary.warnings}</span> warns · <span className="text-muted-foreground font-semibold">{summary.info}</span> info
                  </> : null}</p>
                </div>
              </div>
            ) : null}
            {issues && issues.length > 0 ? (
              <ul className="space-y-1.5" data-testid="ac-issues">
                {issues.map((i) => (
                  <li key={i.id} className="flex items-start gap-2 rounded-md border bg-muted/10 px-3 py-2 text-sm">
                    {i.severity === 'error' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                      : i.severity === 'warn' ? <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs font-mono">{i.rule}</Badge>
                      </div>
                      <p className="mt-1">{i.message}</p>
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-emerald-600" data-testid="ac-clean">{t('accessibility_checker.no_issues')}</p>}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
