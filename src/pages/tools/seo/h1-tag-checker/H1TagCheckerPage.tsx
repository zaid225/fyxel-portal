// H1 Tag Checker page (seo.h1_tag_checker).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface H1TagCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function H1TagCheckerPage({ category, tool }: H1TagCheckerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  count: number | null;
  contents: readonly string[] | null;
  resultStatus: string | null;
  recommendation: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', count: null, contents: null, resultStatus: null, recommendation: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('<html><body><h1>Welcome</h1><p>Hello</p></body></html>');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.h1_tag_checker',
      toolSlug: toolFullSlug,
      inputs: { html },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.contents) ? o.contents.filter((x): x is string => typeof x === 'string') : null;
      setState({
        status: 'success',
        count: typeof o.count === 'number' ? o.count : null,
        contents: list,
        resultStatus: typeof o.status === 'string' ? o.status : null,
        recommendation: typeof o.recommendation === 'string' ? o.recommendation : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const verdictIcon = state.resultStatus === 'ok' ? <CheckCircle2 className="h-6 w-6 text-green-600" /> : state.resultStatus === 'missing' ? <XCircle className="h-6 w-6 text-destructive" /> : <AlertTriangle className="h-6 w-6 text-yellow-600" />;
  const verdictBg = state.resultStatus === 'ok' ? 'bg-green-500/10' : state.resultStatus === 'missing' ? 'bg-destructive/10' : 'bg-yellow-500/10';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="h1c-html">{t('h1_tag_checker.html_label')}</Label>
            <Textarea id="h1c-html" data-testid="h1c-html" rows={10} value={html}
              onChange={(e) => setHtml(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div>
            <Button data-testid="h1c-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="h1c-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.resultStatus !== null ? (
            <>
              <div className={`flex items-center gap-3 rounded-md border p-4 ${verdictBg}`} data-testid="h1c-verdict">
                {verdictIcon}
                <div>
                  <div className="font-medium" data-testid="h1c-status">{t(`h1_tag_checker.status.${state.resultStatus}`)}</div>
                  {state.recommendation ? <div className="text-xs text-muted-foreground mt-1" data-testid="h1c-recommendation">{state.recommendation}</div> : null}
                </div>
              </div>
              {state.contents && state.contents.length > 0 ? (
                <ol className="space-y-1 list-decimal pl-5 text-sm" data-testid="h1c-contents">
                  {state.contents.map((c, i) => <li key={i} className="font-mono">{c}</li>)}
                </ol>
              ) : null}
              <div className="flex gap-3 text-xs text-muted-foreground">
                <span data-testid="h1c-count">{t('h1_tag_checker.count_chip', { n: state.count ?? 0 })}</span>
                {state.durationMs !== null ? <span data-testid="h1c-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="h1c-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
