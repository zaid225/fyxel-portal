// Sort Lines page (TOOL-text.sort_lines — phase-5-tool-builds-p1).
//
// Textarea + 2-mode select (asc/desc) + numeric-collation checkbox.
// Runner contract:
//   { text: string (required), mode?: 'asc'|'desc' (default 'asc'),
//     numeric?: boolean (default false) } → { text: string }
//
// Uses `Intl.Collator(undefined, { numeric, sensitivity: 'base' })` so
// `numeric=true` produces natural order (file2.txt < file10.txt) and
// `sensitivity: 'base'` folds case for primary comparison (a == A).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODE_OPTIONS = ['asc', 'desc'] as const;
type SortMode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: SortMode = 'asc';

export interface SortLinesPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function SortLinesPage({ category, tool }: SortLinesPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <SortLinesBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function SortLinesBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<SortMode>(DEFAULT_MODE);
  const [numeric, setNumeric] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.sort_lines',
      toolSlug: toolFullSlug,
      inputs: { text, mode, numeric },
    });
    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      setState({ status: 'success', output: outputText, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', output: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try {
      await navigator.clipboard.writeText(state.output);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED'
    ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED'
      ? t('shell.error_not_implemented')
      : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sort-lines-text">{t('sort_lines.text_label')}</Label>
            <Textarea
              id="sort-lines-text"
              data-testid="sort-lines-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('sort_lines.text_placeholder')}
              className="resize-y font-mono"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sort-lines-mode">{t('sort_lines.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as SortMode)}>
                <SelectTrigger id="sort-lines-mode" data-testid="sort-lines-mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`sort_lines.mode_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-start gap-3 pt-7">
              <Checkbox
                id="sort-lines-numeric"
                data-testid="sort-lines-numeric"
                checked={numeric}
                onCheckedChange={(v) => setNumeric(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="sort-lines-numeric" className="cursor-pointer">
                  {t('sort_lines.numeric_label')}
                </Label>
                <p className="text-xs text-muted-foreground">{t('sort_lines.numeric_help')}</p>
              </div>
            </div>
          </div>
          <div>
            <Button data-testid="sort-lines-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sort-lines-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre
                data-testid="sort-lines-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sort-lines-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="sort-lines-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="sort-lines-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
