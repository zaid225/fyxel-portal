// JSON Schema Generator page (TOOL-json_data.json_schema_generator — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `json_data-runner.jsonSchemaGenerator` handler.
// Pastes any JSON value, infers a JSON Schema (draft-07/2019-09/2020-12)
// with required-key inference and optional enum inference.
//
// Runner contract (`src/lib/runners/json_data-runner.ts:jsonSchemaGenerator`):
//   - Required `json: string`. Invalid JSON → VALIDATION_FAILED.
//   - Optional `schema_version: 'draft-07'|'2019-09'|'2020-12'` (default draft-07).
//   - Optional `infer_required: boolean` (default true) — emit `required: [...]`.
//   - Optional `infer_enums: boolean` (default false) — emit `enum: [...]` for small unions.
//   - Output: `{ schema, text }`. `text` is the pretty-printed JSON.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, FileJson } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const VERSION_OPTIONS = ['draft-07', '2019-09', '2020-12'] as const;
type VersionOption = (typeof VERSION_OPTIONS)[number];

export interface JsonSchemaGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonSchemaGeneratorPage({
  category,
  tool,
}: JsonSchemaGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonSchemaGeneratorBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  text: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(o: unknown, k: string): string | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : null;
}

function JsonSchemaGeneratorBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [schemaVersion, setSchemaVersion] = useState<VersionOption>('draft-07');
  const [inferRequired, setInferRequired] = useState(true);
  const [inferEnums, setInferEnums] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_schema_generator',
      toolSlug: toolFullSlug,
      inputs: {
        json,
        schema_version: schemaVersion,
        infer_required: inferRequired,
        infer_enums: inferEnums,
      },
    });
    if (result.ok) {
      setState({
        status: 'success',
        text: readString(result.outputs, 'text'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        text: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.text === null) return;
    try {
      await navigator.clipboard.writeText(state.text);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.text !== null
      ? `data:application/schema+json;charset=utf-8,${encodeURIComponent(state.text)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.text !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-schema-json">
              {t('json_schema_generator.json_label')}
            </Label>
            <Textarea
              id="json-schema-json"
              data-testid="json-schema-json"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_schema_generator.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-xs"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="json-schema-version">
                {t('json_schema_generator.version_label')}
              </Label>
              <Select
                value={schemaVersion}
                onValueChange={(v) => setSchemaVersion(v as VersionOption)}
              >
                <SelectTrigger
                  id="json-schema-version"
                  data-testid="json-schema-version"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VERSION_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`json_schema_generator.version_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-start gap-3 pt-7">
              <Checkbox
                id="json-schema-required"
                data-testid="json-schema-required"
                checked={inferRequired}
                onCheckedChange={(v) => setInferRequired(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="json-schema-required" className="cursor-pointer">
                  {t('json_schema_generator.required_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('json_schema_generator.required_help')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 pt-7">
              <Checkbox
                id="json-schema-enums"
                data-testid="json-schema-enums"
                checked={inferEnums}
                onCheckedChange={(v) => setInferEnums(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="json-schema-enums" className="cursor-pointer">
                  {t('json_schema_generator.enums_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('json_schema_generator.enums_help')}
                </p>
              </div>
            </div>
          </div>
          <div>
            <Button
              data-testid="json-schema-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <FileJson className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_schema_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-schema-error">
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
          {showOutput && state.text !== null ? (
            <>
              <pre
                data-testid="json-schema-output"
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.text}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="json-schema-copy"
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
                      data-testid="json-schema-download"
                      href={downloadHref}
                      download="schema.json"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('json_schema_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="json-schema-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-schema-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
