// Grid Generator page (css.grid_generator).
//
// Columns + rows + 2 gaps + 2 align selects → display:grid CSS. Preview:
// colored grid items in a live grid container.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const ALIGN_OPTIONS = ['start', 'end', 'center', 'stretch'] as const;
type Align = (typeof ALIGN_OPTIONS)[number];

export interface GridGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GridGeneratorPage({ category, tool }: GridGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  css: string | null;
  columns: number;
  rows: number;
  colGap: number;
  rowGap: number;
  justifyItems: Align;
  alignItems: Align;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', css: null,
  columns: 3, rows: 2, colGap: 16, rowGap: 16, justifyItems: 'stretch', alignItems: 'stretch',
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [columns, setColumns] = useState('3');
  const [rows, setRows] = useState('2');
  const [colGap, setColGap] = useState('16');
  const [rowGap, setRowGap] = useState('16');
  const [justifyItems, setJustifyItems] = useState<Align>('stretch');
  const [alignItems, setAlignItems] = useState<Align>('stretch');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      ...INITIAL, status: 'running',
      columns: Number(columns), rows: Number(rows), colGap: Number(colGap), rowGap: Number(rowGap),
      justifyItems, alignItems,
    });
    const result = await cssRunner.run({
      toolId: 'css.grid_generator',
      toolSlug: toolFullSlug,
      inputs: {
        columns: Number(columns), rows: Number(rows),
        column_gap: Number(colGap), row_gap: Number(rowGap),
        justify_items: justifyItems, align_items: alignItems,
      },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      setState((s) => ({ ...s, status: 'success', css, errorCode: null, errorMessage: null, durationMs: result.durationMs }));
    } else {
      setState((s) => ({ ...s, status: 'error', css: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs }));
    }
  }

  async function handleCopy() {
    if (state.css === null) return;
    try { await navigator.clipboard.writeText(state.css); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const previewStyle: React.CSSProperties = state.status === 'success' ? {
    display: 'grid',
    gridTemplateColumns: `repeat(${state.columns}, minmax(0, 1fr))`,
    gridTemplateRows: state.rows > 0 ? `repeat(${state.rows}, minmax(0, 1fr))` : undefined,
    columnGap: `${state.colGap}px`,
    rowGap: `${state.rowGap}px`,
    justifyItems: state.justifyItems,
    alignItems: state.alignItems,
  } : {};
  const itemCount = state.status === 'success' ? Math.max(6, state.columns * Math.max(state.rows, 2)) : 6;
  const itemColors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316'];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="grid-columns">{t('grid_generator.columns_label')}</Label>
              <Input id="grid-columns" data-testid="grid-columns" type="number" min={1} step={1} value={columns} onChange={(e) => setColumns(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grid-rows">{t('grid_generator.rows_label')}</Label>
              <Input id="grid-rows" data-testid="grid-rows" type="number" min={0} step={1} value={rows} onChange={(e) => setRows(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grid-col-gap">{t('grid_generator.column_gap_label')}</Label>
              <Input id="grid-col-gap" data-testid="grid-col-gap" type="number" min={0} step={1} value={colGap} onChange={(e) => setColGap(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grid-row-gap">{t('grid_generator.row_gap_label')}</Label>
              <Input id="grid-row-gap" data-testid="grid-row-gap" type="number" min={0} step={1} value={rowGap} onChange={(e) => setRowGap(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="grid-justify">{t('grid_generator.justify_label')}</Label>
              <Select value={justifyItems} onValueChange={(v) => setJustifyItems(v as Align)}>
                <SelectTrigger id="grid-justify" data-testid="grid-justify"><SelectValue /></SelectTrigger>
                <SelectContent>{ALIGN_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="grid-align">{t('grid_generator.align_label')}</Label>
              <Select value={alignItems} onValueChange={(v) => setAlignItems(v as Align)}>
                <SelectTrigger id="grid-align" data-testid="grid-align"><SelectValue /></SelectTrigger>
                <SelectContent>{ALIGN_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid="grid-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="grid-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('grid_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div data-testid="grid-preview" className="rounded-md border bg-muted/20 p-4" style={{ minHeight: 280, ...previewStyle }}>
                {Array.from({ length: itemCount }).map((_, i) => (
                  <div key={i} className="rounded-md text-white text-center font-semibold shadow-sm flex items-center justify-center"
                    style={{ background: itemColors[i % itemColors.length], padding: '24px 12px', minHeight: 60 }}>
                    {i + 1}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="grid-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="grid-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="grid-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="grid-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
