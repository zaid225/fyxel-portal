// Cron Generator page (code.cron_generator).
//
// NB: Despite the slug, the runner is a cron *describer/validator* — it
// takes a 5-field cron expression and returns a human-readable
// description. Runner: { expression } → { expression, fields, description }.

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
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FIELD_KEYS = ['minute', 'hour', 'day_of_month', 'month', 'day_of_week'] as const;
type FieldKey = (typeof FIELD_KEYS)[number];

export interface CronGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CronGeneratorPage({ category, tool }: CronGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
type Fields = Readonly<Record<FieldKey, string>>;
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  expression: string | null;
  fields: Fields | null;
  description: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', expression: null, fields: null, description: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function isFields(v: unknown): v is Fields {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return FIELD_KEYS.every((k) => typeof o[k] === 'string');
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [expr, setExpr] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.cron_generator',
      toolSlug: toolFullSlug,
      inputs: { expression: expr },
    });
    if (result.ok) {
      const expression = typeof result.outputs.expression === 'string' ? result.outputs.expression : '';
      const fields = isFields(result.outputs.fields) ? result.outputs.fields : null;
      const description = typeof result.outputs.description === 'string' ? result.outputs.description : '';
      setState({ status: 'success', expression, fields, description, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.expression === null) return;
    try { await navigator.clipboard.writeText(state.expression); toast.success(t('shell.copied')); }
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
            <Label htmlFor="cron-generator-expr">{t('cron_generator.expression_label')}</Label>
            <Input id="cron-generator-expr" data-testid="cron-generator-expr" type="text"
              value={expr} onChange={(e) => setExpr(e.target.value)}
              placeholder={t('cron_generator.expression_placeholder')}
              className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('cron_generator.help')}</p>
          </div>
          <div>
            <Button data-testid="cron-generator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cron-generator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.fields !== null && state.description !== null ? (
            <>
              <div data-testid="cron-generator-description"
                className="rounded-md border bg-muted/30 p-4 text-base">
                {state.description}
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5" data-testid="cron-generator-fields">
                {FIELD_KEYS.map((k) => (
                  <div key={k} className="rounded-md border bg-muted/20 px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{t(`cron_generator.field_labels.${k}`)}</dt>
                    <dd className="font-mono text-base">{state.fields![k]}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="cron-generator-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('cron_generator.copy_expression')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="cron-generator-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="cron-generator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
