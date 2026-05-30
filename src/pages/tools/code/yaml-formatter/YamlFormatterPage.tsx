// YAML Formatter page (TOOL-code.yaml_formatter — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SIXTH shipped page on the `code-formatter` runner family (html_beautify,
// html_minify ship at the runner level; css_beautify, sql_format,
// js_beautify already have pages). This is a THREE-MODE tool — the
// underlying `yamlFormatter` handler exposes `format` / `minify` /
// `validate` as a single tool, so the page renders different output
// surfaces depending on the picked action:
//
//   - `format`   → output panel with reformatted YAML + Copy + byte_size
//   - `minify`   → output panel with compressed YAML + Copy + byte_size
//   - `validate` → verdict panel (green "Valid YAML" or red "Invalid YAML"
//                  + structured errors list). Same UX shell as
//                  `json_validate` so YAML-validating users get a
//                  familiar surface across the catalog.
//
// Library policy
// ─────────────────────────────────────────────────────────────────────────
// The pure-TS handler in `src/lib/runners/code-formatter.ts:yamlFormatter`
// covers the COMMON structural errors (tab characters in indent,
// inconsistent indent depth, unbalanced flow-style brackets) without
// pulling in `js-yaml` (~30 KB). That's deliberate: most "is my YAML
// shape correct" answers can be derived without a full parser, and the
// chunk-amortisation story for code-formatter stays clean — every future
// library-gated tool we wire in (terser for js_minify, marked for
// markdown_formatter, etc.) gets its own lazy-import boundary. A future
// TOOL-code.yaml_formatter-v2 follow-up can promote the validator to
// `js-yaml.load()` under the same `await import('js-yaml')` pattern
// jsBeautify proved out — but the contract surfaced here is the same in
// both worlds, so a promotion would be invisible to this page.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`yaml`) + action <Select> (`format` | `minify` | `validate`).
//   - Conditional indent <Select> (`2` | `4`) shown only when
//     action='format'. minify ignores indent; validate is a verdict op.
//   - Run button → dispatches to `codeFormatterRunner`.
//   - format/minify output card with Copy + byte-size chip + duration chip.
//   - validate verdict card (green/red) with a typed errors list +
//     duration chip. No Copy on the verdict surface (mirrors json_validate).
//   - Inline error block for VALIDATION_FAILED (empty input / unknown
//     action — runner-level guards).
//
// Runner contract pins (`src/lib/runners/code-formatter.ts:yamlFormatter`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `yaml: string` (non-empty). Empty / missing →
//      `VALIDATION_FAILED`. (Diverges from json_validate, which gracefully
//      returns `valid: false` for empty input — the YAML runner is stricter
//      because its three-action shape needs a non-empty payload for every
//      branch.)
//   2. `action` defaults to `'format'`. Unknown action (e.g. 'foo') →
//      `VALIDATION_FAILED`. Allowed values: `format` / `minify` / `validate`.
//   3. format output: `{ code, byte_size, action }`. Indent rewritten to
//      multiples of `indent_size` (default 2) based on the detected
//      smallest non-zero leading-space unit in the input.
//   4. minify output: `{ code, byte_size, action }`. Strips comments,
//      strips blank lines, trims trailing whitespace per line.
//   5. validate output: `{ valid, errors, action }`. `errors` is a
//      string[] with line-tagged messages (e.g. "Line 3: tab character
//      in indentation"). NEVER throws on invalid input — invalid YAML
//      lands in the `valid: false` verdict, same as json_validate.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Copy, FileCheck2, XCircle } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeFormatterRunner } from '@/lib/runners/code-formatter';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const ACTION_OPTIONS = ['format', 'minify', 'validate'] as const;
type ActionOption = (typeof ACTION_OPTIONS)[number];
const DEFAULT_ACTION: ActionOption = 'format';

const INDENT_OPTIONS = ['2', '4'] as const;
type IndentOption = (typeof INDENT_OPTIONS)[number];
const DEFAULT_INDENT: IndentOption = '2';

export interface YamlFormatterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function YamlFormatterPage({ category, tool }: YamlFormatterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <YamlFormatterBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  // Set when action='format' | 'minify' and the run succeeded.
  output: string | null;
  byteSize: number | null;
  // Set when action='validate' and the run succeeded.
  verdict: { valid: boolean; errors: string[] } | null;
  // The action that the LAST successful run used — pins the rendered
  // surface so swapping the picker pre-run doesn't swap the output panel.
  ranAction: ActionOption | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  byteSize: null,
  verdict: null,
  ranAction: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readCode(outputs: unknown): string {
  if (!outputs || typeof outputs !== 'object') return '';
  const v = (outputs as Record<string, unknown>).code;
  return typeof v === 'string' ? v : '';
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function readVerdict(outputs: unknown): { valid: boolean; errors: string[] } | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const o = outputs as Record<string, unknown>;
  if (typeof o.valid !== 'boolean') return null;
  const rawErrors = o.errors;
  const errors = Array.isArray(rawErrors)
    ? rawErrors.filter((e): e is string => typeof e === 'string')
    : [];
  return { valid: o.valid, errors };
}

function YamlFormatterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [yaml, setYaml] = useState('');
  const [action, setAction] = useState<ActionOption>(DEFAULT_ACTION);
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const inputs: Record<string, unknown> = { yaml, action };
    if (action === 'format') {
      inputs.indent_size = indent === '4' ? 4 : 2;
    }

    const result = await codeFormatterRunner.run({
      toolId: 'code.yaml_formatter',
      toolSlug: toolFullSlug,
      inputs,
    });

    if (result.ok) {
      if (action === 'validate') {
        setState({
          status: 'success',
          output: null,
          byteSize: null,
          verdict: readVerdict(result.outputs),
          ranAction: action,
          errorCode: null,
          errorMessage: null,
          durationMs: result.durationMs,
        });
      } else {
        setState({
          status: 'success',
          output: readCode(result.outputs),
          byteSize: readNumber(result.outputs, 'byte_size'),
          verdict: null,
          ranAction: action,
          errorCode: null,
          errorMessage: null,
          durationMs: result.durationMs,
        });
      }
    } else {
      setState({
        status: 'error',
        output: null,
        byteSize: null,
        verdict: null,
        ranAction: action,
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

  const showFormatOutput =
    state.status === 'success'
    && (state.ranAction === 'format' || state.ranAction === 'minify')
    && state.output !== null
    && state.output.length > 0;
  const showValidateOutput =
    state.status === 'success' && state.ranAction === 'validate' && state.verdict !== null;
  const hasAnyOutput = showFormatOutput || showValidateOutput;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="yaml-formatter-input">{t('yaml_formatter.yaml_label')}</Label>
            <Textarea
              id="yaml-formatter-input"
              data-testid="yaml-formatter-input"
              rows={12}
              value={yaml}
              onChange={(e) => setYaml(e.target.value)}
              placeholder={t('yaml_formatter.yaml_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('yaml_formatter.yaml_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="yaml-formatter-action">{t('yaml_formatter.action_label')}</Label>
              <Select value={action} onValueChange={(v) => setAction(v as ActionOption)}>
                <SelectTrigger
                  id="yaml-formatter-action"
                  data-testid="yaml-formatter-action"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTION_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`yaml_formatter.action_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('yaml_formatter.action_help')}</p>
            </div>
            {action === 'format' ? (
              <div className="space-y-2">
                <Label htmlFor="yaml-formatter-indent">
                  {t('yaml_formatter.indent_label')}
                </Label>
                <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
                  <SelectTrigger
                    id="yaml-formatter-indent"
                    data-testid="yaml-formatter-indent"
                    className="w-full"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INDENT_OPTIONS.map((opt) => (
                      <SelectItem key={opt} value={opt}>
                        {t(`yaml_formatter.indent_options.${opt}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {t('yaml_formatter.indent_help')}
                </p>
              </div>
            ) : null}
          </div>
          <div>
            <Button
              data-testid="yaml-formatter-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {isRunning
                ? t('shell.running_cta')
                : t(`yaml_formatter.run_cta_${action}`)}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="yaml-formatter-error">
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
          {showFormatOutput ? (
            <>
              <pre
                data-testid="yaml-formatter-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="yaml-formatter-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? (
                    <span data-testid="yaml-formatter-bytes">
                      {t('yaml_formatter.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="yaml-formatter-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : null}

          {showValidateOutput && state.verdict !== null ? (
            <div className="space-y-3">
              {state.verdict.valid ? (
                <div
                  data-testid="yaml-formatter-verdict-valid"
                  className="flex items-start gap-3 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3"
                >
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-medium text-emerald-700 dark:text-emerald-300">
                      {t('yaml_formatter.result.valid_title')}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('yaml_formatter.result.valid_blurb')}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  data-testid="yaml-formatter-verdict-invalid"
                  className="flex items-start gap-3 rounded-md border border-rose-500/30 bg-rose-500/10 p-3"
                >
                  <XCircle
                    className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium text-rose-700 dark:text-rose-300">
                      {t('yaml_formatter.result.invalid_title', {
                        count: state.verdict.errors.length,
                      })}
                    </p>
                    {state.verdict.errors.length > 0 ? (
                      <ul
                        data-testid="yaml-formatter-error-list"
                        className="mt-2 list-disc space-y-1 pl-5 text-xs text-rose-700/80 dark:text-rose-300/80"
                      >
                        {state.verdict.errors.map((msg) => (
                          <li key={msg} className="font-mono leading-snug">
                            {msg}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>
              )}
              {state.durationMs !== null ? (
                <div className="flex justify-end">
                  <span
                    data-testid="yaml-formatter-duration"
                    className="text-xs text-muted-foreground"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {!hasAnyOutput ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="yaml-formatter-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
