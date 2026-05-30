// YAML to JSON page (TOOL-json_data.yaml_to_json — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// Thin UI page for the `json_data.yaml_to_json` tool. Seventh shipped tool
// in the `json_data` category, paired with `json_to_yaml` (which shipped
// in the prior iteration). Reverse-direction: paste YAML → get pretty
// JSON. Costs $0 of chunk delta on top of `json_to_yaml` because the
// js-yaml resident bytes are already in the `json_data-runner` chunk —
// this iteration only adds the `yamlToJson` handler bytes (~20 LoC of
// glue) + the page chunk.
//
// Load-bearing contract pins (runner at `src/lib/runners/json_data-runner.ts`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Input key is `yaml`; output shape is `{ text: <pretty-json> }`.
//      JSON output is always 2-space indented — the inventory has no
//      `indent` option for this tool, so we keep it deterministic to
//      avoid drift between the page UI and the inventory contract.
//   2. Empty / whitespace-only input surfaces as `errorCode:
//      'VALIDATION_FAILED'` with message containing "empty". Mirrors
//      `jsonValidate` and `jsonFormat`.
//   3. js-yaml's `YAMLException` (malformed YAML) is wrapped as
//      `ValidationError` in the runner, so syntax errors land as
//      `'VALIDATION_FAILED'` not `'HANDLER_THREW'`. This is the
//      load-bearing reason there's no separate "syntax error" branch
//      in this page — every parse failure routes through the destructive
//      Alert via the shared `error_validation` copy.
//   4. js-yaml v4's `yaml.load()` is the SAFE variant (DEFAULT_SCHEMA).
//      Untrusted paste-in YAML cannot construct callable values. See the
//      `yamlToJson` block comment in the runner for the schema details.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single Textarea (`yaml`) — no Options card (output indent is fixed
//     at 2 spaces; sort key order is YAML-input order).
//   - Convert button → dispatches directly to `jsonDataRunner.run()`.
//   - Output card: `<pre>` of the pretty JSON, Copy button, duration chip.
//   - Destructive Alert on `ok: false`, mirroring sibling json_data tools.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change — manual Convert keeps it parity with the
//     other json_data pages (large YAML can be cost-heavy to parse).
//   - Indent / sortKeys controls — inventory doesn't specify them, and
//     the sibling JsonFormatPage already handles JSON re-formatting if
//     the user wants different output indent.
//   - Download-as-file CTA — Batch 04 PRD-08 file-output surface.
//   - Draft / history / favorites / share / embed — Batch 04 + SHARING-01.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileJson } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YamlToJsonPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function YamlToJsonPage({ category, tool }: YamlToJsonPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <YamlToJsonBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

// Defensive reader — the runner's success shape is `{ text: <string> }`,
// but treating a missing `text` as the empty string keeps the page from
// rendering `undefined` if a future runner branch ever short-circuits.
function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

function YamlToJsonBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [yamlText, setYamlText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await jsonDataRunner.run({
      toolId: 'json_data.yaml_to_json',
      toolSlug: toolFullSlug,
      inputs: { yaml: yamlText },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readText(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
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
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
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
            <Label htmlFor="yaml-to-json-input">{t('yaml_to_json.yaml_label')}</Label>
            <Textarea
              id="yaml-to-json-input"
              data-testid="yaml-to-json-input"
              rows={10}
              value={yamlText}
              onChange={(e) => setYamlText(e.target.value)}
              placeholder={t('yaml_to_json.yaml_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('yaml_to_json.yaml_help')}</p>
          </div>

          <div>
            <Button
              data-testid="yaml-to-json-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <FileJson className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('yaml_to_json.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="yaml-to-json-error">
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
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre
                data-testid="yaml-to-json-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="yaml-to-json-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.durationMs !== null ? (
                    <span data-testid="yaml-to-json-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="yaml-to-json-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
