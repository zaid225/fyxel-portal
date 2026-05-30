// JSX to HTML page (code.jsx_to_html).
//
// Reverse of HTML to JSX. Rewrites JSX-canonical attribute names back to
// HTML (className → class, htmlFor → for). Runner: { jsx } → { html }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsxToHtmlPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsxToHtmlPage({ category, tool }: JsxToHtmlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', output: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [jsx, setJsx] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await codeRunner.run({
      toolId: 'code.jsx_to_html',
      toolSlug: toolFullSlug,
      inputs: { jsx },
    });
    if (result.ok) {
      const out = typeof result.outputs.html === 'string' ? result.outputs.html : '';
      setState({ status: 'success', output: out, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', output: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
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
            <Label htmlFor="jsx-to-html-jsx">{t('jsx_to_html.jsx_label')}</Label>
            <Textarea id="jsx-to-html-jsx" data-testid="jsx-to-html-jsx" rows={8} value={jsx}
              onChange={(e) => setJsx(e.target.value)} placeholder={t('jsx_to_html.jsx_placeholder')}
              className="resize-y font-mono text-xs" />
            <p className="text-xs text-muted-foreground">{t('jsx_to_html.help')}</p>
          </div>
          <div>
            <Button data-testid="jsx-to-html-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jsx-to-html-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="jsx-to-html-output"
                className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="jsx-to-html-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="jsx-to-html-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="jsx-to-html-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
