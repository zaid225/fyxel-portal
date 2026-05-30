// .gitignore Generator page (TOOL-code.gitignore_generator — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.gitignoreGenerator` handler. Multi-select
// of 8 language presets (node/python/java/go/rust/ruby/swift/csharp) → emits
// a concatenated .gitignore file.
//
// Runner contract (`src/lib/runners/code-runner.ts:gitignoreGenerator`):
//   - Required `languages: string | string[]`. Empty → VALIDATION_FAILED.
//     If a string, comma- or whitespace-split. Unknown languages collect
//     into `unknown_languages` (warning, not failure, unless ALL are
//     unknown).
//   - Output: `{ content: string, unknown_languages: string[] }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, FileX } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const PRESETS = ['node', 'python', 'java', 'go', 'rust', 'ruby', 'swift', 'csharp'] as const;
type Preset = (typeof PRESETS)[number];

export interface GitignoreGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function GitignoreGeneratorPage({
  category,
  tool,
}: GitignoreGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <GitignoreGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  content: string | null;
  unknownLanguages: string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  content: null,
  unknownLanguages: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readStringArr(outputs: unknown, key: string): string[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  if (!Array.isArray(v)) return null;
  return v.map((x) => (typeof x === 'string' ? x : String(x)));
}

function GitignoreGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [selected, setSelected] = useState<Set<Preset>>(new Set(['node']));
  const [state, setState] = useState<RunState>(INITIAL);

  function toggle(preset: Preset, checked: boolean): void {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(preset);
      else next.delete(preset);
      return next;
    });
  }

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.gitignore_generator',
      toolSlug: toolFullSlug,
      inputs: { languages: Array.from(selected) },
    });
    if (result.ok) {
      setState({
        status: 'success',
        content: readString(result.outputs, 'content'),
        unknownLanguages: readStringArr(result.outputs, 'unknown_languages'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        content: null,
        unknownLanguages: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.content === null) return;
    try {
      await navigator.clipboard.writeText(state.content);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.content !== null
      ? `data:text/plain;charset=utf-8,${encodeURIComponent(state.content)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.content !== null;
  const noneSelected = selected.size === 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('gitignore_generator.languages_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-xs text-muted-foreground">
            {t('gitignore_generator.languages_help')}
          </p>
          <div
            className="grid gap-3 sm:grid-cols-2 md:grid-cols-4"
            data-testid="gitignore-presets"
          >
            {PRESETS.map((preset) => (
              <div key={preset} className="flex items-center gap-2">
                <Checkbox
                  id={`gitignore-${preset}`}
                  data-testid={`gitignore-${preset}`}
                  checked={selected.has(preset)}
                  onCheckedChange={(v) => toggle(preset, v === true)}
                />
                <Label
                  htmlFor={`gitignore-${preset}`}
                  className="cursor-pointer capitalize"
                >
                  {t(`gitignore_generator.preset_${preset}`)}
                </Label>
              </div>
            ))}
          </div>
          <div>
            <Button
              data-testid="gitignore-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning || noneSelected}
              className="gap-2"
            >
              <FileX className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('gitignore_generator.run_cta')}
            </Button>
            {noneSelected ? (
              <p className="mt-2 text-xs text-muted-foreground">
                {t('gitignore_generator.no_selection_hint')}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="gitignore-error">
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
          {showOutput && state.content !== null ? (
            <>
              <pre
                data-testid="gitignore-output"
                aria-label={t('gitignore_generator.content_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.content}</code>
              </pre>
              {state.unknownLanguages !== null && state.unknownLanguages.length > 0 ? (
                <Alert data-testid="gitignore-unknown-warning">
                  <AlertTitle>{t('gitignore_generator.unknown_title')}</AlertTitle>
                  <AlertDescription>
                    {t('gitignore_generator.unknown_blurb', {
                      list: state.unknownLanguages.join(', '),
                    })}
                  </AlertDescription>
                </Alert>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="gitignore-copy"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={handleCopy}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a
                      data-testid="gitignore-download"
                      href={downloadHref}
                      download=".gitignore"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('gitignore_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="gitignore-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="gitignore-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
