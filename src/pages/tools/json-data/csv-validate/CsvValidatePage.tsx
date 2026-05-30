// CSV Validate page (json_data.csv_validate).
//
// Verdict-style page (mirrors JsonValidatePage). Runner returns
// { valid, errors: [{ line, message }], row_count, column_count }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Play, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_DELIMITER = ',';

export interface CsvValidatePageProps { category: PublicCategory; tool: PublicTool; }
export default function CsvValidatePage({ category, tool }: CsvValidatePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface CsvError { line?: number; message?: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  valid: boolean | null;
  errors: CsvError[] | null;
  rowCount: number | null;
  columnCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', valid: null, errors: null, rowCount: null, columnCount: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function isErrorArray(v: unknown): v is CsvError[] {
  return Array.isArray(v) && v.every((x) => x && typeof x === 'object');
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [csv, setCsv] = useState('');
  const [delimiter, setDelimiter] = useState<string>(DEFAULT_DELIMITER);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.csv_validate',
      toolSlug: toolFullSlug,
      inputs: { csv, delimiter },
    });
    if (result.ok) {
      const valid = result.outputs.valid === true;
      const errors = isErrorArray(result.outputs.errors) ? (result.outputs.errors as CsvError[]) : [];
      const rowCount = typeof result.outputs.row_count === 'number' ? result.outputs.row_count : null;
      const columnCount = typeof result.outputs.column_count === 'number' ? result.outputs.column_count : null;
      setState({ status: 'success', valid, errors, rowCount, columnCount, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
            <Label htmlFor="csv-validate-csv">{t('csv_validate.csv_label')}</Label>
            <Textarea id="csv-validate-csv" data-testid="csv-validate-csv" rows={8} value={csv}
              onChange={(e) => setCsv(e.target.value)} placeholder={t('csv_validate.csv_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="csv-validate-delimiter">{t('csv_validate.delimiter_label')}</Label>
            <Input id="csv-validate-delimiter" data-testid="csv-validate-delimiter" type="text"
              value={delimiter} onChange={(e) => setDelimiter(e.target.value)}
              placeholder={t('csv_validate.delimiter_placeholder')} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('csv_validate.delimiter_help')}</p>
          </div>
          <div>
            <Button data-testid="csv-validate-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="csv-validate-error">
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
                <span data-testid="csv-validate-valid">{t('csv_validate.valid_title')}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p className="text-sm text-emerald-700/80 dark:text-emerald-300/80">
                {t('csv_validate.valid_blurb', { rows: state.rowCount ?? 0, cols: state.columnCount ?? 0 })}
              </p>
              {state.durationMs !== null ? (
                <span className="inline-block text-xs text-muted-foreground" data-testid="csv-validate-duration">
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
                <span data-testid="csv-validate-invalid">
                  {t('csv_validate.invalid_title', { count: state.errors?.length ?? 0 })}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ul data-testid="csv-validate-errors" className="space-y-1.5 text-sm">
                {state.errors?.slice(0, 50).map((e, i) => (
                  <li key={`${e.line}-${i}`} className="font-mono text-xs">
                    {typeof e.line === 'number' ? (
                      <span className="font-medium">{t('csv_validate.error_line', { line: e.line })}</span>
                    ) : null}{' '}
                    <span>{e.message ?? '(no message)'}</span>
                  </li>
                ))}
              </ul>
              {state.durationMs !== null ? (
                <span className="mt-3 inline-block text-xs text-muted-foreground" data-testid="csv-validate-duration">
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
            <p className="text-sm text-muted-foreground" data-testid="csv-validate-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
