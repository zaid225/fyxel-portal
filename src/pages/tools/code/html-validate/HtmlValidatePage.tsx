// HTML Validate page (code.html_validate).
//
// Validate-style verdict page (green/rose card). Runner returns
// { valid, errors: [{ line, column, message }] }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Play, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HtmlValidatePageProps { category: PublicCategory; tool: PublicTool; }
export default function HtmlValidatePage({ category, tool }: HtmlValidatePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface HtmlError { line?: number; column?: number; message?: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  valid: boolean | null;
  errors: HtmlError[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', valid: null, errors: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function isErrorArray(v: unknown): v is HtmlError[] {
  return Array.isArray(v) && v.every((x) => x && typeof x === 'object');
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.html_validate',
      toolSlug: toolFullSlug,
      inputs: { html },
    });
    if (result.ok) {
      const valid = result.outputs.valid === true;
      const errors = isErrorArray(result.outputs.errors) ? (result.outputs.errors as HtmlError[]) : [];
      setState({ status: 'success', valid, errors, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="html-validate-html">{t('html_validate.html_label')}</Label>
            <Textarea id="html-validate-html" data-testid="html-validate-html" rows={8} value={html}
              onChange={(e) => setHtml(e.target.value)} placeholder={t('html_validate.html_placeholder')}
              className="resize-y font-mono text-xs" />
            <p className="text-xs text-muted-foreground">{t('html_validate.help')}</p>
          </div>
          <div>
            <Button data-testid="html-validate-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="html-validate-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' ? (
        state.valid ? (
          <Card className="border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-500/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span data-testid="html-validate-valid">{t('html_validate.valid_title')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-emerald-700/80 dark:text-emerald-300/80">{t('html_validate.valid_blurb')}</p>
              {state.durationMs !== null ? (
                <span className="mt-2 inline-block text-xs text-muted-foreground" data-testid="html-validate-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </CardContent>
          </Card>
        ) : (
          <Card className="border-rose-500/40 bg-rose-500/5 dark:bg-rose-500/10">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg text-rose-700 dark:text-rose-300">
                <XCircle className="h-5 w-5" aria-hidden="true" />
                <span data-testid="html-validate-invalid">
                  {t('html_validate.invalid_title', { count: state.errors?.length ?? 0 })}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul data-testid="html-validate-errors" className="space-y-2 text-sm">
                {state.errors?.slice(0, 50).map((e, i) => (
                  <li key={`${e.line}-${e.column}-${i}`} className="font-mono text-xs">
                    {typeof e.line === 'number' ? (
                      <span className="font-medium">{t('html_validate.error_line', { line: e.line, column: e.column ?? 0 })}</span>
                    ) : null}{' '}
                    <span>{e.message ?? '(no message)'}</span>
                  </li>
                ))}
              </ul>
              {state.durationMs !== null ? (
                <span className="mt-3 inline-block text-xs text-muted-foreground" data-testid="html-validate-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </CardContent>
          </Card>
        )
      ) : state.status !== 'error' ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="html-validate-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
