// Markdown Formatter page (code.markdown_formatter).
//
// Textarea + list_marker select + max_blank_runs numeric. Runner converts
// setext → ATX headings, normalises list markers, collapses long blank
// runs. Output: { code, byte_size, line_count }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeFormatterRunner } from '@/lib/runners/code-formatter';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MARKER_OPTIONS = ['-', '*', '+'] as const;
type Marker = (typeof MARKER_OPTIONS)[number];
const DEFAULT_MARKER: Marker = '-';
const DEFAULT_BLANKS = 1;

export interface MarkdownFormatterPageProps { category: PublicCategory; tool: PublicTool; }
export default function MarkdownFormatterPage({ category, tool }: MarkdownFormatterPageProps) {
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
  byteSize: number | null;
  lineCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', output: null, byteSize: null, lineCount: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [markdown, setMarkdown] = useState('');
  const [marker, setMarker] = useState<Marker>(DEFAULT_MARKER);
  const [maxBlanks, setMaxBlanks] = useState<string>(String(DEFAULT_BLANKS));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const parsedBlanks = Number(maxBlanks);
    const result = await codeFormatterRunner.run({
      toolId: 'code.markdown_formatter',
      toolSlug: toolFullSlug,
      inputs: {
        markdown,
        list_marker: marker,
        max_blank_runs: Number.isFinite(parsedBlanks) ? parsedBlanks : DEFAULT_BLANKS,
      },
    });
    if (result.ok) {
      const code = typeof result.outputs.code === 'string' ? result.outputs.code : '';
      const byteSize = typeof result.outputs.byte_size === 'number' ? result.outputs.byte_size : null;
      const lineCount = typeof result.outputs.line_count === 'number' ? result.outputs.line_count : null;
      setState({ status: 'success', output: code, byteSize, lineCount, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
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
            <Label htmlFor="markdown-formatter-md">{t('markdown_formatter.markdown_label')}</Label>
            <Textarea id="markdown-formatter-md" data-testid="markdown-formatter-md" rows={8} value={markdown}
              onChange={(e) => setMarkdown(e.target.value)} placeholder={t('markdown_formatter.markdown_placeholder')}
              className="resize-y font-mono text-xs" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="markdown-formatter-marker">{t('markdown_formatter.marker_label')}</Label>
              <Select value={marker} onValueChange={(v) => setMarker(v as Marker)}>
                <SelectTrigger id="markdown-formatter-marker" data-testid="markdown-formatter-marker">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MARKER_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>{t(`markdown_formatter.marker_options.${opt}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="markdown-formatter-blanks">{t('markdown_formatter.blanks_label')}</Label>
              <Input id="markdown-formatter-blanks" data-testid="markdown-formatter-blanks" type="number"
                inputMode="numeric" min={0} max={10} step={1}
                value={maxBlanks} onChange={(e) => setMaxBlanks(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('markdown_formatter.blanks_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="markdown-formatter-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="markdown-formatter-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre data-testid="markdown-formatter-output"
                className="overflow-x-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="markdown-formatter-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3">
                  {state.lineCount !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="markdown-formatter-lines-chip">
                      {t('markdown_formatter.lines_chip', { count: state.lineCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="markdown-formatter-bytes-chip">
                      {t('markdown_formatter.bytes_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="markdown-formatter-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="markdown-formatter-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
