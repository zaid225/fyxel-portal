// Regex to Plain English page (TOOL-code.regex_to_english — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.regexToEnglish` handler. Token-by-token
// best-effort breakdown of any JavaScript regex into plain English.
//
// Runner contract (`src/lib/runners/code-runner.ts:regexToEnglish`):
//   - Required `regex: string`. Invalid regex → VALIDATION_FAILED.
//   - Output: `{ explanation: string, parts: string[] }`. `explanation` is
//     the parts joined by ' → '; `parts` is the per-token array.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, MessageSquareText } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RegexToEnglishPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function RegexToEnglishPage({ category, tool }: RegexToEnglishPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <RegexToEnglishBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  explanation: string | null;
  parts: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  explanation: null,
  parts: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readParts(outputs: unknown): string[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).parts;
  if (!Array.isArray(v)) return null;
  return v.map((p) => (typeof p === 'string' ? p : String(p)));
}

function RegexToEnglishBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [regex, setRegex] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.regex_to_english',
      toolSlug: toolFullSlug,
      inputs: { regex },
    });
    if (result.ok) {
      setState({
        status: 'success',
        explanation: readString(result.outputs, 'explanation'),
        parts: readParts(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        explanation: null,
        parts: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.explanation === null) return;
    try {
      await navigator.clipboard.writeText(state.explanation);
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
  const showOutput =
    state.status === 'success' && state.parts !== null && state.parts.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="regex-to-english-input">
              {t('regex_to_english.regex_label')}
            </Label>
            <Input
              id="regex-to-english-input"
              data-testid="regex-to-english-input"
              value={regex}
              onChange={(e) => setRegex(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleRun();
                }
              }}
              placeholder={t('regex_to_english.regex_placeholder')}
              spellCheck={false}
              className="font-mono text-base"
            />
            <p className="text-xs text-muted-foreground">
              {t('regex_to_english.regex_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="regex-to-english-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <MessageSquareText className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('regex_to_english.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="regex-to-english-error">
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
        <CardContent className="space-y-4">
          {showOutput && state.parts !== null ? (
            <>
              <div
                className="rounded-md border bg-muted/30 p-4 text-base"
                data-testid="regex-to-english-explanation"
              >
                {state.explanation}
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('regex_to_english.parts_heading')}
                </p>
                <ol
                  className="space-y-1 list-decimal list-inside text-sm"
                  data-testid="regex-to-english-parts"
                >
                  {state.parts.map((p, i) => (
                    <li key={i} data-testid={`regex-to-english-part-${i}`}>
                      {p}
                    </li>
                  ))}
                </ol>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="regex-to-english-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('regex_to_english.copy_cta')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span data-testid="regex-to-english-count">
                    {t('regex_to_english.parts_chip', { count: state.parts.length })}
                  </span>
                  {state.durationMs !== null ? (
                    <span data-testid="regex-to-english-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="regex-to-english-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
