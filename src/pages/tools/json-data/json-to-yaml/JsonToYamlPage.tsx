// JSON to YAML page (TOOL-json_data.json_to_yaml — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// Thin UI page for the `json_data.json_to_yaml` tool. Sixth shipped tool
// in the `json_data` category (after json_format, json_minify, json_validate,
// json_to_csv, csv_to_json). FIRST library-backed json_data tool — opens
// the `js-yaml` dependency surface that `yaml_to_json` will also reuse
// on its own ship iteration.
//
// Load-bearing contract pins (runner at `src/lib/runners/json_data-runner.ts`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Input key is `json`; output shape is `{ text: <yaml-string> }`
//      with NO trailing newline (runner strips js-yaml's `\n` for parity
//      with `jsonFormat`).
//   2. `indent` option is one of `'2' | '4' | 'tab'`. `'tab'` maps to
//      8-space indent at the runner because js-yaml's `indent` requires
//      a positive integer.
//   3. `sort_keys` option toggles js-yaml's `sortKeys: true` for
//      alphabetical key ordering. Default `false` preserves input order.
//   4. Validation failures (empty input / bad JSON / unrepresentable
//      values) surface as `ok: false` with `errorCode: 'VALIDATION_FAILED'`.
//      The runner wraps js-yaml's `YAMLException` in `ValidationError`.
//   5. Runner is `noRefs: true` so duplicate JSON refs do NOT emit YAML
//      anchors (`&ref_0`) — most paste-from-JSON users don't want those.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`json`) + Select (`indent`: 2 / 4 / tab) + Switch
//     (`sort_keys`). Three controls matches the pattern other JSON tools
//     use without overloading the UX.
//   - Convert button → dispatches directly to `jsonDataRunner.run()`.
//   - Output card: `<pre>` of the YAML, Copy button, duration chip.
//   - Destructive Alert on `ok: false`, mirroring sibling tools.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Auto-run on input change. Manual Convert keeps it parity with the
//     other json_data pages and avoids paying YAML serialization cost
//     on every keystroke for large inputs.
//   - Download-as-file CTA — Batch 04 PRD-08 file-output surface.
//   - Draft / history / favorites / share / embed — Batch 04 + SHARING-01.
//   - Reverse direction (YAML → JSON) — separate tool ship
//     `TOOL-json_data.yaml_to_json` in this same batch.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, FileCode2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonToYamlPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonToYamlPage({ category, tool }: JsonToYamlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonToYamlBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

type IndentChoice = '2' | '4' | 'tab';

// Defensive reader — the runner's success shape is `{ text: <string> }`
// but treating a missing `text` as the empty string keeps the page from
// rendering `undefined` if a future runner branch ever short-circuits.
function readText(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).text;
  return typeof v === 'string' ? v : '';
}

function JsonToYamlBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [indent, setIndent] = useState<IndentChoice>('2');
  const [sortKeys, setSortKeys] = useState(false);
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
      toolId: 'json_data.json_to_yaml',
      toolSlug: toolFullSlug,
      inputs: {
        json,
        indent,
        sort_keys: sortKeys,
      },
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
            <Label htmlFor="json-to-yaml-input">{t('json_to_yaml.json_label')}</Label>
            <Textarea
              id="json-to-yaml-input"
              data-testid="json-to-yaml-input"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_to_yaml.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_to_yaml.json_help')}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="json-to-yaml-indent">{t('json_to_yaml.indent_label')}</Label>
              <Select
                value={indent}
                onValueChange={(v) => setIndent(v as IndentChoice)}
              >
                <SelectTrigger
                  id="json-to-yaml-indent"
                  data-testid="json-to-yaml-indent"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2">{t('json_to_yaml.indent_2')}</SelectItem>
                  <SelectItem value="4">{t('json_to_yaml.indent_4')}</SelectItem>
                  <SelectItem value="tab">{t('json_to_yaml.indent_tab')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="json-to-yaml-sort">{t('json_to_yaml.sort_label')}</Label>
              <div className="flex items-center gap-3 pt-1">
                <Switch
                  id="json-to-yaml-sort"
                  data-testid="json-to-yaml-sort"
                  checked={sortKeys}
                  onCheckedChange={setSortKeys}
                />
                <span className="text-xs text-muted-foreground">
                  {t('json_to_yaml.sort_help')}
                </span>
              </div>
            </div>
          </div>

          <div>
            <Button
              data-testid="json-to-yaml-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <FileCode2 className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_to_yaml.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-to-yaml-error">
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
                data-testid="json-to-yaml-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="json-to-yaml-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  {state.durationMs !== null ? (
                    <span data-testid="json-to-yaml-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-to-yaml-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
