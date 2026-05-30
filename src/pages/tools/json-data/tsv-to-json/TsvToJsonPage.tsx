// TSV to JSON page (json_data.tsv_to_json).
//
// Textarea + has-header Checkbox. Runner parses TSV; when has_header is
// true it uses the first row as the object keys, otherwise it emits an
// array of arrays. Runner: { tsv, has_header=true } → { json, text,
// row_count }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TsvToJsonPageProps { category: PublicCategory; tool: PublicTool; }
export default function TsvToJsonPage({ category, tool }: TsvToJsonPageProps) {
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
  rowCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, rowCount: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [tsv, setTsv] = useState('');
  const [hasHeader, setHasHeader] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.tsv_to_json',
      toolSlug: toolFullSlug,
      inputs: { tsv, has_header: hasHeader },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const rowCount = typeof result.outputs.row_count === 'number' ? result.outputs.row_count : null;
      setState({ status: 'success', output: outputText, rowCount, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({
        status: 'error', output: null, rowCount: null,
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
            <Label htmlFor="tsv-to-json-tsv">{t('tsv_to_json.tsv_label')}</Label>
            <Textarea id="tsv-to-json-tsv" data-testid="tsv-to-json-tsv" rows={6} value={tsv}
              onChange={(e) => setTsv(e.target.value)} placeholder={t('tsv_to_json.tsv_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="flex items-start gap-3">
            <Checkbox id="tsv-to-json-header" data-testid="tsv-to-json-header"
              checked={hasHeader} onCheckedChange={(v) => setHasHeader(v === true)} />
            <div className="space-y-1 leading-none">
              <Label htmlFor="tsv-to-json-header" className="cursor-pointer">
                {t('tsv_to_json.has_header_label')}
              </Label>
              <p className="text-xs text-muted-foreground">{t('tsv_to_json.has_header_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="tsv-to-json-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tsv-to-json-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="tsv-to-json-output"
                className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tsv-to-json-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3">
                  {state.rowCount !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="tsv-to-json-rows-chip">
                      {t('tsv_to_json.rows_chip', { count: state.rowCount })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="tsv-to-json-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tsv-to-json-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
