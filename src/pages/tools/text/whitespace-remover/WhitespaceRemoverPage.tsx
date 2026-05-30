// Whitespace Remover page (TOOL-text.whitespace_remover — phase-5-tool-builds-p1).
//
// Textarea + 3-mode select (trim/collapse/all). Runner contract:
//   { text: string (required), mode?: 'trim'|'collapse'|'all' (default 'all') }
//     → { text: string }
//   trim    = split on \r?\n, .trim() each line, join with \n
//   collapse = [ \t]+ → single space (other whitespace preserved)
//   all     = \s+ → '' (every whitespace byte stripped)

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODE_OPTIONS = ['all', 'trim', 'collapse'] as const;
type WhitespaceMode = (typeof MODE_OPTIONS)[number];
const DEFAULT_MODE: WhitespaceMode = 'all';

export interface WhitespaceRemoverPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function WhitespaceRemoverPage({ category, tool }: WhitespaceRemoverPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <WhitespaceRemoverBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function WhitespaceRemoverBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<WhitespaceMode>(DEFAULT_MODE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });
    const result = await textRunner.run({
      toolId: 'text.whitespace_remover',
      toolSlug: toolFullSlug,
      inputs: { text, mode },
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
            <Label htmlFor="whitespace-remover-text">{t('whitespace_remover.text_label')}</Label>
            <Textarea
              id="whitespace-remover-text"
              data-testid="whitespace-remover-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('whitespace_remover.text_placeholder')}
              className="resize-y font-mono"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="whitespace-remover-mode">{t('whitespace_remover.mode_label')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as WhitespaceMode)}>
              <SelectTrigger id="whitespace-remover-mode" data-testid="whitespace-remover-mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODE_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`whitespace_remover.mode_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('whitespace_remover.mode_help')}</p>
          </div>
          <div>
            <Button data-testid="whitespace-remover-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="whitespace-remover-error">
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
                data-testid="whitespace-remover-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="whitespace-remover-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="whitespace-remover-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="whitespace-remover-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
