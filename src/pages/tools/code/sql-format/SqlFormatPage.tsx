// SQL Formatter page (TOOL-code.sql_format — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// THIRD tool in the `code.*` category and THIRD consumer of the
// `code-formatter` runner. Pure additive ship — the runner chunk
// (`code-formatter`) was already extracted as a shared chunk when
// CssBeautifyPage landed; this page only adds its own ~3 kB lazy chunk
// plus the inventory's mandated inputs (sql + dialect) on top of the
// established CssBeautifyPage shell. No new library deps — `sqlFormat()`
// is a zero-dep tokenize-by-keyword reformatter.
//
// Structurally a near-clone of CssBeautifyPage with these deltas:
//   1. **Input field name** — `css` → `sql`. The runner's
//      `requireString(inputs, 'sql')` is the contract pin.
//   2. **Extra control** — dialect <Select> (postgres / mysql / sqlite /
//      mssql / oracle), defaulting to `postgres` per inventory spec
//      `planning/TOOLS_INVENTORY.json#tool_id=code.sql_format`.
//   3. **Chip key** — `rule_count` → `line_count`. The SQL formatter
//      returns the post-reflow line count (one top-level clause per line).
//   4. **Dialect chip** — extra chip echoing the dialect actually applied
//      (the runner echoes it back so we surface it for confidence).
//   5. **Locale namespace** — `sql_format.*` with `lines` chip ICU
//      ("{{lines}} lines") and `dialect_options` ICU for the dialect labels.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`sql`) + dialect <Select> + indent <Select>
//     (`2` | `4` | `tab`). Defaults mirror `sqlFormat()` —
//     `dialect='postgres'`, `indent_size=2`, `uppercase=true` (runner
//     default; not exposed as a UI control yet — the inventory only
//     mandates `sql` + `dialect`).
//   - Format button → dispatches to `codeFormatterRunner`.
//   - Output card with Copy + dialect chip + line-count chip + byte-size
//     chip + duration chip.
//   - Inline error block for VALIDATION_FAILED (empty input or unknown
//     dialect — the latter shouldn't reach here because the Select only
//     exposes the 5 valid dialects, but pinning the error path is cheap).
//
// Runner contract pins (`src/lib/runners/code-formatter.ts:568`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `sql: string` (non-empty). Empty / missing →
//      `VALIDATION_FAILED`.
//   2. `dialect: 'postgres'|'mysql'|'sqlite'|'mssql'|'oracle'`. Defaults
//      to `'postgres'`. Unknown dialect → `VALIDATION_FAILED`.
//   3. `indent` (whitespace string) takes precedence over `indent_size`
//      (number). Page mapping: '2'/'4' → `indent_size`; 'tab' → `indent: '\t'`.
//   4. Output `{ code, byte_size, line_count, dialect }` — `code` is the
//      formatted SQL (top-level clauses on their own lines, keywords
//      uppercased, strings/comments protected verbatim).
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Sparkles } from 'lucide-react';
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

const DIALECT_OPTIONS = ['postgres', 'mysql', 'sqlite', 'mssql', 'oracle'] as const;
type DialectOption = (typeof DIALECT_OPTIONS)[number];
const DEFAULT_DIALECT: DialectOption = 'postgres';

const INDENT_OPTIONS = ['2', '4', 'tab'] as const;
type IndentOption = (typeof INDENT_OPTIONS)[number];
const DEFAULT_INDENT: IndentOption = '2';

/** Translate the UI indent option into the runner's input shape. */
function indentInputs(opt: IndentOption): Record<string, unknown> {
  if (opt === 'tab') return { indent: '\t' };
  return { indent_size: opt === '4' ? 4 : 2 };
}

export interface SqlFormatPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function SqlFormatPage({ category, tool }: SqlFormatPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <SqlFormatBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  byteSize: number | null;
  lineCount: number | null;
  dialect: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  byteSize: null,
  lineCount: null,
  dialect: null,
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

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function SqlFormatBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [sql, setSql] = useState('');
  const [dialect, setDialect] = useState<DialectOption>(DEFAULT_DIALECT);
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeFormatterRunner.run({
      toolId: 'code.sql_format',
      toolSlug: toolFullSlug,
      inputs: { sql, dialect, ...indentInputs(indent) },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readCode(result.outputs),
        byteSize: readNumber(result.outputs, 'byte_size'),
        lineCount: readNumber(result.outputs, 'line_count'),
        dialect: readString(result.outputs, 'dialect'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        byteSize: null,
        lineCount: null,
        dialect: null,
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

  const hasOutput =
    state.status === 'success' && state.output !== null && state.output.length > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sql-format-input">{t('sql_format.sql_label')}</Label>
            <Textarea
              id="sql-format-input"
              data-testid="sql-format-input"
              rows={10}
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              placeholder={t('sql_format.sql_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('sql_format.sql_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sql-format-dialect">
                {t('sql_format.dialect_label')}
              </Label>
              <Select
                value={dialect}
                onValueChange={(v) => setDialect(v as DialectOption)}
              >
                <SelectTrigger
                  id="sql-format-dialect"
                  data-testid="sql-format-dialect"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DIALECT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`sql_format.dialect_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('sql_format.dialect_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="sql-format-indent">
                {t('sql_format.indent_label')}
              </Label>
              <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
                <SelectTrigger
                  id="sql-format-indent"
                  data-testid="sql-format-indent"
                  className="w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INDENT_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`sql_format.indent_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('sql_format.indent_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="sql-format-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('sql_format.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sql-format-error">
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
          {hasOutput ? (
            <>
              <pre
                data-testid="sql-format-output"
                className="max-h-[32rem] overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="sql-format-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.dialect !== null ? (
                    <span data-testid="sql-format-dialect-chip">
                      {t('sql_format.dialect_chip', { dialect: state.dialect })}
                    </span>
                  ) : null}
                  {state.lineCount !== null ? (
                    <span data-testid="sql-format-lines">
                      {t('sql_format.lines', { lines: state.lineCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="sql-format-bytes">
                      {t('sql_format.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="sql-format-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="sql-format-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
