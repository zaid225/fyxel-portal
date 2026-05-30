// JSON to TypeScript Interface page (TOOL-code.json_to_typescript — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `json-to-code.jsonToTypeScript` handler. Pastes a
// JSON sample, infers an `export interface` (one per nested object) with
// nullable + optional inference, emits the TypeScript source. The root
// type name is configurable via the `root_name` input (default 'Root').
//
// Runner contract (`src/lib/runners/json-to-code.ts:jsonToTypeScript`):
//   - Required `json: string`. Invalid JSON → VALIDATION_FAILED.
//   - Optional `root_name: string` default 'Root' — PascalCased before use.
//   - Output: `{ code: string }`. Multiple `export interface` blocks for
//     nested objects; type-alias fallback for primitive/array roots.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, FileCode } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonToCodeRunner } from '@/lib/runners/json-to-code';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonToTypeScriptPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonToTypeScriptPage({ category, tool }: JsonToTypeScriptPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonToTypeScriptBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function JsonToTypeScriptBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [rootName, setRootName] = useState('Root');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonToCodeRunner.run({
      toolId: 'code.json_to_typescript',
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
            <Label htmlFor="json-to-ts-json">{t('json_to_typescript.json_label')}</Label>
            <Textarea
              id="json-to-ts-json"
              data-testid="json-to-ts-json"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_to_typescript.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('json_to_typescript.json_help')}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="json-to-ts-root">{t('json_to_typescript.root_label')}</Label>
            <Input
              id="json-to-ts-root"
              data-testid="json-to-ts-root"
              value={rootName}
              onChange={(e) => setRootName(e.target.value)}
              placeholder="Root"
              className="font-mono text-sm max-w-[16rem]"
            />
            <p className="text-xs text-muted-foreground">
              {t('json_to_typescript.root_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="json-to-ts-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <FileCode className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_to_typescript.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-to-ts-error">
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
                data-testid="json-to-ts-output"
                aria-label={t('json_to_typescript.code_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.code}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="json-to-ts-copy"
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
                      data-testid="json-to-ts-download"
                      href={downloadHref}
                      download="types.ts"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('json_to_typescript.download_cta')}
                    </a>
                  </Button>
                </div>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="json-to-ts-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-to-ts-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
