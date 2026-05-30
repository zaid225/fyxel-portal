// JSON Diff page (TOOL-json_data.json_diff — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `json_data-runner.jsonDiff` handler. Two JSON inputs
// + Compute button → diff ops list (add/remove/replace, each with $.path
// + before/after values) + stat chips (additions / deletions / changes /
// identical-or-not).
//
// Runner contract:
//   - Required `json_a` + `json_b` strings. Invalid JSON → VALIDATION_FAILED.
//   - Output: `{ diff: JsonDiffOp[], additions, deletions, changes, identical }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, GitCompareArrows } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface DiffOp {
  op: 'add' | 'remove' | 'replace';
  path: string;
  value?: unknown;
  before?: unknown;
  after?: unknown;
}

export interface JsonDiffPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonDiffPage({ category, tool }: JsonDiffPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonDiffBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  diff: DiffOp[] | null;
  additions: number | null;
  deletions: number | null;
  changes: number | null;
  identical: boolean | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  diff: null,
  additions: null,
  deletions: null,
  changes: null,
  identical: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readDiff(outputs: unknown): DiffOp[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).diff;
  if (!Array.isArray(v)) return null;
  return v.filter(
    (op): op is DiffOp =>
      !!op &&
      typeof op === 'object' &&
      ['add', 'remove', 'replace'].includes((op as DiffOp).op) &&
      typeof (op as DiffOp).path === 'string',
  );
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function readBool(outputs: unknown, key: string): boolean | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'boolean' ? v : null;
}

function fmt(value: unknown): string {
  if (value === undefined) return '';
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function JsonDiffBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [jsonA, setJsonA] = useState('');
  const [jsonB, setJsonB] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_diff',
      toolSlug: toolFullSlug,
      inputs: { json_a: jsonA, json_b: jsonB },
    });
    if (result.ok) {
      setState({
        status: 'success',
        diff: readDiff(result.outputs),
        additions: readNumber(result.outputs, 'additions'),
        deletions: readNumber(result.outputs, 'deletions'),
        changes: readNumber(result.outputs, 'changes'),
        identical: readBool(result.outputs, 'identical'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        diff: null,
        additions: null,
        deletions: null,
        changes: null,
        identical: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.diff === null) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(state.diff, null, 2));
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
  const showOutput = state.status === 'success' && state.diff !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="json-diff-a">{t('json_diff.left_label')}</Label>
              <Textarea
                id="json-diff-a"
                data-testid="json-diff-a"
                rows={10}
                value={jsonA}
                onChange={(e) => setJsonA(e.target.value)}
                placeholder={t('json_diff.left_placeholder')}
                spellCheck={false}
                className="resize-y font-mono text-xs"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="json-diff-b">{t('json_diff.right_label')}</Label>
              <Textarea
                id="json-diff-b"
                data-testid="json-diff-b"
                rows={10}
                value={jsonB}
                onChange={(e) => setJsonB(e.target.value)}
                placeholder={t('json_diff.right_placeholder')}
                spellCheck={false}
                className="resize-y font-mono text-xs"
              />
            </div>
          </div>
          <div>
            <Button
              data-testid="json-diff-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_diff.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-diff-error">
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
          {showOutput && state.diff !== null ? (
            <>
              <div className="flex flex-wrap items-center gap-2" data-testid="json-diff-stats">
                {state.identical === true ? (
                  <Badge
                    variant="outline"
                    className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    data-testid="json-diff-identical"
                  >
                    {t('json_diff.identical_badge')}
                  </Badge>
                ) : null}
                {state.additions !== null ? (
                  <Badge
                    variant="outline"
                    className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                    data-testid="json-diff-additions"
                  >
                    +{state.additions} {t('json_diff.additions')}
                  </Badge>
                ) : null}
                {state.deletions !== null ? (
                  <Badge
                    variant="outline"
                    className="bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30"
                    data-testid="json-diff-deletions"
                  >
                    −{state.deletions} {t('json_diff.deletions')}
                  </Badge>
                ) : null}
                {state.changes !== null ? (
                  <Badge
                    variant="outline"
                    className="bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                    data-testid="json-diff-changes"
                  >
                    ~{state.changes} {t('json_diff.changes')}
                  </Badge>
                ) : null}
              </div>
              <div
                className="rounded-md border overflow-hidden"
                data-testid="json-diff-output"
              >
                {state.diff.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">
                    {t('json_diff.no_diff')}
                  </p>
                ) : (
                  <table className="w-full font-mono text-xs">
                    <thead className="bg-muted/30">
                      <tr>
                        <th className="text-left px-3 py-2 font-medium w-20">
                          {t('json_diff.col_op')}
                        </th>
                        <th className="text-left px-3 py-2 font-medium">
                          {t('json_diff.col_path')}
                        </th>
                        <th className="text-left px-3 py-2 font-medium hidden md:table-cell">
                          {t('json_diff.col_value')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.diff.map((op, i) => {
                        const cls =
                          op.op === 'add'
                            ? 'bg-emerald-500/10'
                            : op.op === 'remove'
                              ? 'bg-rose-500/10'
                              : 'bg-amber-500/10';
                        const value =
                          op.op === 'add'
                            ? fmt(op.value)
                            : op.op === 'remove'
                              ? fmt(op.before)
                              : `${fmt(op.before)} → ${fmt(op.after)}`;
                        return (
                          <tr
                            key={`${op.path}-${i}`}
                            className={`border-t ${cls}`}
                            data-testid={`json-diff-row-${i}`}
                            data-op={op.op}
                          >
                            <td className="px-3 py-1.5 font-semibold uppercase">
                              {op.op}
                            </td>
                            <td className="px-3 py-1.5">{op.path}</td>
                            <td className="px-3 py-1.5 break-all hidden md:table-cell">
                              {value}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="json-diff-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('json_diff.copy_cta')}
                </Button>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="json-diff-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="json-diff-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
