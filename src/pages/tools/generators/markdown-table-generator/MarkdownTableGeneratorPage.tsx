// Markdown Table Generator page (TOOL-generators.markdown_table_generator — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `generators-runner.markdownTableGenerator` handler.
// Paste CSV or TSV from a spreadsheet → get a GFM-formatted pipe table.
// First row becomes the header.
//
// Runner contract (`src/lib/runners/generators-runner.ts:markdownTableGenerator`):
//   - One of: `csv: string` OR `tsv: string`. Empty → VALIDATION_FAILED.
//   - Output: `{ table, headers, row_count, column_count, alignments }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Table } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMAT_OPTIONS = ['csv', 'tsv'] as const;
type FormatOption = (typeof FORMAT_OPTIONS)[number];

export interface MarkdownTableGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function MarkdownTableGeneratorPage({
  category,
  tool,
}: MarkdownTableGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <MarkdownTableGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  table: string | null;
  rowCount: number | null;
  columnCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  table: null,
  rowCount: null,
  columnCount: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(o: unknown, k: string): string | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : null;
}

function readNumber(o: unknown, k: string): number | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function MarkdownTableGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [format, setFormat] = useState<FormatOption>('csv');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await generatorsRunner.run({
      toolId: 'generators.markdown_table_generator',
      toolSlug: toolFullSlug,
      inputs: format === 'csv' ? { csv: text } : { tsv: text },
    });
    if (result.ok) {
      setState({
        status: 'success',
        table: readString(result.outputs, 'table'),
        rowCount: readNumber(result.outputs, 'row_count'),
        columnCount: readNumber(result.outputs, 'column_count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        table: null,
        rowCount: null,
        columnCount: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.table === null) return;
    try {
      await navigator.clipboard.writeText(state.table);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.table !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="md-table-format">
              {t('markdown_table_generator.format_label')}
            </Label>
            <Select value={format} onValueChange={(v) => setFormat(v as FormatOption)}>
              <SelectTrigger
                id="md-table-format"
                data-testid="md-table-format"
                className="w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="csv">
                  {t('markdown_table_generator.format_options.csv')}
                </SelectItem>
                <SelectItem value="tsv">
                  {t('markdown_table_generator.format_options.tsv')}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="md-table-text">
              {t('markdown_table_generator.text_label')}
            </Label>
            <Textarea
              id="md-table-text"
              data-testid="md-table-text"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                format === 'csv'
                  ? t('markdown_table_generator.csv_placeholder')
                  : t('markdown_table_generator.tsv_placeholder')
              }
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('markdown_table_generator.text_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="md-table-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Table className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('markdown_table_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="md-table-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {showOutput && state.table !== null ? (
            <>
              <pre
                data-testid="md-table-output"
                className="max-h-[28rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                {state.table}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="md-table-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {state.rowCount !== null ? (
                    <Badge variant="outline" data-testid="md-table-rows">
                      {t('markdown_table_generator.rows_chip', { count: state.rowCount })}
                    </Badge>
                  ) : null}
                  {state.columnCount !== null ? (
                    <Badge variant="outline" data-testid="md-table-cols">
                      {t('markdown_table_generator.cols_chip', { count: state.columnCount })}
                    </Badge>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="md-table-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="md-table-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
