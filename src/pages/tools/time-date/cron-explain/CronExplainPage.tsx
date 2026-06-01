// Cron Explain page (time_date.cron_explain).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CronExplainPageProps { category: PublicCategory; tool: PublicTool; }
export default function CronExplainPage({ category, tool }: CronExplainPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  summary: string | null;
  fields: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', summary: null, fields: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [expr, setExpr] = useState('*/15 * * * 1-5');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await timeDateRunner.run({
      toolId: 'time_date.cron_explain',
      toolSlug: toolFullSlug,
      inputs: { expression: expr },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        summary: typeof o.summary === 'string' ? o.summary : null,
        fields: o.fields && typeof o.fields === 'object' ? o.fields as Record<string, unknown> : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.summary) return;
    try { await navigator.clipboard.writeText(state.summary); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ce-expr">{t('cron_explain.expression_label')}</Label>
            <Input id="ce-expr" data-testid="ce-expr" type="text" value={expr}
              onChange={(e) => setExpr(e.target.value)} className="font-mono"
              placeholder="*/15 * * * 1-5" />
            <p className="text-xs text-muted-foreground">{t('cron_explain.expression_help')}</p>
          </div>
          <div>
            <Button data-testid="ce-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ce-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.summary ? (
            <>
              <div data-testid="ce-summary" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-lg">{state.summary}</div>
              {state.fields ? (
                <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-testid="ce-fields">
                  {Object.entries(state.fields).map(([k, v]) => (
                    <div key={k} className="rounded-md border bg-muted/20 px-2 py-1 text-center">
                      <dt className="text-xs text-muted-foreground">{k}</dt>
                      <dd className="font-mono text-sm">{String(v)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="ce-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="ce-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ce-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
