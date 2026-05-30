// Add Line Numbers page (TOOL-text.add_line_numbers — phase-5-tool-builds-p1).
//
// Textarea + numeric start + text separator. Runner contract:
//   { text: string (required), start?: number (default 1, Math.floor'd),
//     separator?: string (default '. ') } → { text: string }
//
// Width is computed from the LAST line number so all numbers right-align
// within a fixed-width gutter (lines 1..9 → "1. ", "9. "; lines 1..100
// → "  1. ", "100. ").

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_START = 1;
const DEFAULT_SEPARATOR = '. ';

export interface AddLineNumbersPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function AddLineNumbersPage({ category, tool }: AddLineNumbersPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <AddLineNumbersBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function AddLineNumbersBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [start, setStart] = useState<string>(String(DEFAULT_START));
  const [separator, setSeparator] = useState<string>(DEFAULT_SEPARATOR);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const parsedStart = Number(start);
    const result = await textRunner.run({
      toolId: 'text.add_line_numbers',
      toolSlug: toolFullSlug,
      inputs: {
        text,
        start: Number.isFinite(parsedStart) ? parsedStart : DEFAULT_START,
        separator,
      },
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
            <Label htmlFor="add-line-numbers-text">{t('add_line_numbers.text_label')}</Label>
            <Textarea
              id="add-line-numbers-text"
              data-testid="add-line-numbers-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('add_line_numbers.text_placeholder')}
              className="resize-y font-mono"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="add-line-numbers-start">{t('add_line_numbers.start_label')}</Label>
              <Input
                id="add-line-numbers-start"
                data-testid="add-line-numbers-start"
                type="number"
                inputMode="numeric"
                step={1}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t('add_line_numbers.start_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="add-line-numbers-separator">{t('add_line_numbers.separator_label')}</Label>
              <Input
                id="add-line-numbers-separator"
                data-testid="add-line-numbers-separator"
                type="text"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
                placeholder={t('add_line_numbers.separator_placeholder')}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">{t('add_line_numbers.separator_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="add-line-numbers-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="add-line-numbers-error">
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
                data-testid="add-line-numbers-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="add-line-numbers-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="add-line-numbers-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="add-line-numbers-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
