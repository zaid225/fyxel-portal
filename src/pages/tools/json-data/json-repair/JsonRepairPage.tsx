// JSON Repair page (json_data.json_repair).
//
// Best-effort heuristic repair (no LLM). Runner returns { text, repaired:
// boolean, error?, original }. If repaired=true, the output is reformatted
// JSON; if false, the runner emits whatever it could salvage plus an error
// message describing what couldn't be fixed.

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
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonRepairPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonRepairPage({ category, tool }: JsonRepairPageProps) {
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
  repaired: boolean | null;
  partialError: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, repaired: null, partialError: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [broken, setBroken] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_repair',
      toolSlug: toolFullSlug,
      inputs: { broken_json: broken },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const repaired = result.outputs.repaired === true;
      const partialError = typeof result.outputs.error === 'string' ? result.outputs.error : null;
      setState({
        status: 'success', output: outputText, repaired, partialError,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error', output: null, repaired: null, partialError: null,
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
            <Label htmlFor="json-repair-broken">{t('json_repair.broken_label')}</Label>
            <Textarea id="json-repair-broken" data-testid="json-repair-broken" rows={8} value={broken}
              onChange={(e) => setBroken(e.target.value)} placeholder={t('json_repair.broken_placeholder')}
              className="resize-y font-mono text-xs" />
            <p className="text-xs text-muted-foreground">{t('json_repair.help')}</p>
          </div>
          <div>
            <Button data-testid="json-repair-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-repair-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <div className="flex items-center gap-2" data-testid="json-repair-status">
                {state.repaired ? (
                  <span className="rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-3 py-1 text-xs font-medium">
                    {t('json_repair.status_repaired')}
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-3 py-1 text-xs font-medium">
                    {t('json_repair.status_partial')}
                  </span>
                )}
              </div>
              {state.partialError ? (
                <Alert variant="default" data-testid="json-repair-partial-error">
                  <AlertDescription className="text-xs">{state.partialError}</AlertDescription>
                </Alert>
              ) : null}
              <pre data-testid="json-repair-output"
                className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="json-repair-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="json-repair-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-repair-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
