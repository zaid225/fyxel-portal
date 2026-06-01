// TSV Converter page (file_conversion.tsv_converter).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `Name\tScore\tNote\nAlice\t90\tTop scorer\nBob\t72\tSolid\nCharlie\t84\tGreat`;

const TARGETS = ['csv', 'json'] as const;
type Target = (typeof TARGETS)[number];

export interface TsvConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TsvConverterPage({ category, tool }: TsvConverterPageProps) {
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
  columnCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', output: null, rowCount: null, columnCount: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [tsv, setTsv] = useState(SAMPLE);
  const [target, setTarget] = useState<Target>('csv');
  const [hasHeader, setHasHeader] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await fileConversionRunner.run({
      toolId: 'file_conversion.tsv_converter',
      toolSlug: toolFullSlug,
      inputs: { tsv, target, has_header: hasHeader },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const out = target === 'csv'
        ? (typeof o.csv === 'string' ? o.csv : null)
        : (typeof o.json === 'string' ? o.json : null);
      setState({
        status: 'success',
        output: out,
        rowCount: typeof o.row_count === 'number' ? o.row_count : null,
        columnCount: typeof o.column_count === 'number' ? o.column_count : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.output) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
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
            <Label htmlFor="tsv-tsv">{t('tsv_converter.tsv_label')}</Label>
            <Textarea id="tsv-tsv" data-testid="tsv-tsv" rows={10} value={tsv}
              onChange={(e) => setTsv(e.target.value)} spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tsv-target">{t('tsv_converter.target_label')}</Label>
              <Select value={target} onValueChange={(v) => setTarget(v as Target)}>
                <SelectTrigger id="tsv-target" data-testid="tsv-target"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TARGETS.map((tt) => <SelectItem key={tt} value={tt}>{t(`tsv_converter.target_options.${tt}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="tsv-header" data-testid="tsv-header" checked={hasHeader}
                onCheckedChange={(v) => setHasHeader(v === true)} />
              <Label htmlFor="tsv-header">{t('tsv_converter.header_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="tsv-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tsv-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output ? (
            <>
              <pre data-testid="tsv-output" className="max-h-96 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.output}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tsv-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.rowCount !== null ? <span data-testid="tsv-rows">{t('tsv_converter.rows_chip', { n: state.rowCount })}</span> : null}
                  {state.columnCount !== null ? <span data-testid="tsv-cols">{t('tsv_converter.cols_chip', { n: state.columnCount })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="tsv-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tsv-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
