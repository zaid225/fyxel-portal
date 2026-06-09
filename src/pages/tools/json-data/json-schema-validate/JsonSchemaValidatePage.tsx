// JSON Schema Validate page (json_data.json_schema_validate).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Play, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE_SCHEMA = `{
  "type": "object",
  "required": ["id", "name", "email"],
  "properties": {
    "id": { "type": "integer", "minimum": 1 },
    "name": { "type": "string", "minLength": 1 },
    "email": { "type": "string", "format": "email" },
    "age": { "type": "integer", "minimum": 0 }
  },
  "additionalProperties": false
}`;
const SAMPLE_DATA = `{
  "id": 42,
  "name": "Alice",
  "email": "alice@example.com",
  "age": 28
}`;

export interface JsonSchemaValidatePageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonSchemaValidatePage({ category, tool }: JsonSchemaValidatePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface AjvError { instancePath?: string; schemaPath?: string; keyword?: string; params?: Record<string, unknown>; message?: string; }
interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  valid: boolean | null;
  errors: readonly AjvError[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', valid: null, errors: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [schema, setSchema] = useState(SAMPLE_SCHEMA);
  const [data, setData] = useState(SAMPLE_DATA);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_schema_validate',
      toolSlug: toolFullSlug,
      inputs: { schema, data },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const errs = Array.isArray(o.errors) ? o.errors as AjvError[] : [];
      setState({
        status: 'success',
        valid: typeof o.valid === 'boolean' ? o.valid : null,
        errors: errs,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="jsv-schema">{t('json_schema_validate.schema_label')}</Label>
              <Textarea id="jsv-schema" data-testid="jsv-schema" rows={14} value={schema}
                onChange={(e) => setSchema(e.target.value)} spellCheck={false} className="resize-y font-mono text-xs" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="jsv-data">{t('json_schema_validate.data_label')}</Label>
              <Textarea id="jsv-data" data-testid="jsv-data" rows={14} value={data}
                onChange={(e) => setData(e.target.value)} spellCheck={false} className="resize-y font-mono text-xs" />
            </div>
          </div>
          <div>
            <Button data-testid="jsv-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jsv-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.valid !== null ? (
            <>
              <div className={`flex items-center gap-3 rounded-md border p-4 ${state.valid ? 'bg-green-500/10' : 'bg-destructive/10'}`} data-testid="jsv-verdict">
                {state.valid
                  ? <CheckCircle2 className="h-6 w-6 text-green-600" aria-hidden="true" />
                  : <XCircle className="h-6 w-6 text-destructive" aria-hidden="true" />}
                <div className="font-medium">
                  {state.valid ? t('json_schema_validate.valid_label') : t('json_schema_validate.invalid_label')}
                </div>
              </div>
              {state.errors && state.errors.length > 0 ? (
                <ul className="space-y-2 text-sm" data-testid="jsv-errors">
                  {state.errors.map((err, i) => (
                    <li key={i} className="rounded-md border bg-muted/20 px-3 py-2">
                      <div className="font-mono text-xs text-muted-foreground">{err.instancePath || '<root>'} · {err.keyword}</div>
                      <div className="text-sm">{err.message ?? JSON.stringify(err)}</div>
                    </li>
                  ))}
                </ul>
              ) : null}
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="jsv-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="jsv-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
