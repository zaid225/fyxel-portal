// JSON to Zod Schema page (TOOL-code.json_to_zod — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.jsonToZod` handler. Near-clone of
// JsonToTypeScriptPage with two deltas: (1) dispatch to code-runner (not
// json-to-code), (2) i18n namespace `json_to_zod` + download filename
// `schema.ts`. The runner emits a self-contained file with the
// `import { z } from 'zod'` header so the output is paste-ready.
//
// Runner contract (`src/lib/runners/code-runner.ts:jsonToZod`):
//   - Required `json: string`. Invalid JSON → VALIDATION_FAILED.
//   - Optional `root_name: string` default 'Root'.
//   - Output: `{ code: string }`. Self-contained — includes the `z` import
//     + `export const RootSchema = z.object({...})` + matching
//     `export type Root = z.infer<typeof RootSchema>`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonToZodPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonToZodPage({ category, tool }: JsonToZodPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonToZodBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  code: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function JsonToZodBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [rootName, setRootName] = useState('Root');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.json_to_zod',
      toolSlug: toolFullSlug,
      inputs: { json, root_name: rootName.trim() || 'Root' },
    });
    if (result.ok) {
      setState({
        status: 'success',
        code: readString(result.outputs, 'code'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        code: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.code === null) return;
    try {
      await navigator.clipboard.writeText(state.code);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.code !== null
      ? `data:text/typescript;charset=utf-8,${encodeURIComponent(state.code)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');

  const showOutput = state.status === 'success' && state.code !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-to-zod-json">{t('json_to_zod.json_label')}</Label>
            <Textarea
              id="json-to-zod-json"
              data-testid="json-to-zod-json"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_to_zod.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_to_zod.json_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="json-to-zod-root">{t('json_to_zod.root_label')}</Label>
            <Input
              id="json-to-zod-root"
              data-testid="json-to-zod-root"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              placeholder="Root"
              className="font-mono text-sm max-w-[16rem]"
            />
            <p className="text-xs text-muted-foreground">{t('json_to_zod.root_help')}</p>
          </div>
          <div>
            <Button
              data-testid="json-to-zod-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_to_zod.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-to-zod-error">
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
          {showOutput && state.code !== null ? (
            <>
              <pre
                data-testid="json-to-zod-output"
                aria-label={t('json_to_zod.code_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.code}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="json-to-zod-copy"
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
                      data-testid="json-to-zod-download"
                      href={downloadHref}
                      download="schema.ts"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('json_to_zod.download_cta')}
                    </a>
                  </Button>
                </div>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="json-to-zod-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-to-zod-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
