// Docker Run to Compose page (TOOL-code.docker_run_to_compose — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.dockerRunToCompose` handler. Parses any
// `docker run ...` command (handling -p / -v / -e / --name / --restart) and
// emits an equivalent `docker-compose.yml` snippet.
//
// Runner contract (`src/lib/runners/code-runner.ts:dockerRunToCompose`):
//   - Required `command: string` (the docker run invocation). Missing or
//     no image name → VALIDATION_FAILED.
//   - Output: `{ yaml: string, service: string }`. Page reads both.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Container, Copy, Download } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DockerRunToComposePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function DockerRunToComposePage({
  category,
  tool,
}: DockerRunToComposePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DockerRunToComposeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  yaml: string | null;
  service: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  yaml: null,
  service: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function DockerRunToComposeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [command, setCommand] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.docker_run_to_compose',
      toolSlug: toolFullSlug,
      inputs: { command },
    });
    if (result.ok) {
      setState({
        status: 'success',
        yaml: readString(result.outputs, 'yaml'),
        service: readString(result.outputs, 'service'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        yaml: null,
        service: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.yaml === null) return;
    try {
      await navigator.clipboard.writeText(state.yaml);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.yaml !== null
      ? `data:application/x-yaml;charset=utf-8,${encodeURIComponent(state.yaml)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.yaml !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="docker-command">{t('docker_run_to_compose.command_label')}</Label>
            <Textarea
              id="docker-command"
              data-testid="docker-command"
              rows={6}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder={t('docker_run_to_compose.command_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('docker_run_to_compose.command_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="docker-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Container className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('docker_run_to_compose.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="docker-error">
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
          {showOutput && state.yaml !== null ? (
            <>
              {state.service !== null ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('docker_run_to_compose.service_label')}
                  </span>
                  <Badge variant="outline" data-testid="docker-service" className="font-mono">
                    {state.service}
                  </Badge>
                </div>
              ) : null}
              <pre
                data-testid="docker-output"
                aria-label={t('docker_run_to_compose.yaml_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.yaml}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="docker-copy"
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
                      data-testid="docker-download"
                      href={downloadHref}
                      download="docker-compose.yml"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('docker_run_to_compose.download_cta')}
                    </a>
                  </Button>
                </div>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="docker-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="docker-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
