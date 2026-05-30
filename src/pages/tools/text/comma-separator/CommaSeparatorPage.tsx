// Comma Separator page (TOOL-text.comma_separator — phase-5-tool-builds-p1).
//
// Textarea + separator input. Runner:
//   { text, separator=', ' } → { text, count }
// Splits on \r?\n, .trim()s each, drops empty, joins with separator.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_SEPARATOR = ', ';

export interface CommaSeparatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CommaSeparatorPage({ category, tool }: CommaSeparatorPageProps) {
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
  itemCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, itemCount: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [separator, setSeparator] = useState<string>(DEFAULT_SEPARATOR);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, itemCount: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.comma_separator',
      toolSlug: toolFullSlug,
      inputs: { text, separator },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const count = typeof result.outputs.count === 'number' ? result.outputs.count : null;
      setState({
        status: 'success', output: outputText, itemCount: count,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error', output: null, itemCount: null,
        errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs,
      });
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
            <Label htmlFor="comma-separator-text">{t('comma_separator.text_label')}</Label>
            <Textarea id="comma-separator-text" data-testid="comma-separator-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('comma_separator.text_placeholder')}
              className="resize-y font-mono" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="comma-separator-separator">{t('comma_separator.separator_label')}</Label>
            <Input id="comma-separator-separator" data-testid="comma-separator-separator" type="text"
              value={separator} onChange={(e) => setSeparator(e.target.value)}
              placeholder={t('comma_separator.separator_placeholder')} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('comma_separator.separator_help')}</p>
          </div>
          <div>
            <Button data-testid="comma-separator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="comma-separator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="comma-separator-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="comma-separator-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3">
                  {state.itemCount !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="comma-separator-items-chip">
                      {t('comma_separator.items_chip', { count: state.itemCount })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="comma-separator-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="comma-separator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
