// Code Diff Viewer page (TOOL-code.code_diff — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-runner.codeDiff` handler. Pure-JS LCS diff
// (no library). Renders hunks as a unified-style diff with left/right
// line-number gutter and +/-/space prefix.
//
// Runner contract (`src/lib/runners/code-runner.ts:codeDiff`):
//   - Required `left: string` + `right: string`. Missing → VALIDATION_FAILED.
//   - Optional `ignore_whitespace: boolean` (default false).
//   - Output: `{ hunks: [{ type: 'equal'|'add'|'remove', line, leftLine,
//     rightLine }], stats: { added, removed, unchanged } }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, GitCompare } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface DiffHunk {
  type: 'equal' | 'add' | 'remove';
  line: string;
  leftLine: number | null;
  rightLine: number | null;
}

interface DiffStats {
  added: number;
  removed: number;
  unchanged: number;
}

export interface CodeDiffPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CodeDiffPage({ category, tool }: CodeDiffPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CodeDiffBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hunks: DiffHunk[] | null;
  stats: DiffStats | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  hunks: null,
  stats: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function asHunks(outputs: unknown): DiffHunk[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const arr = (outputs as Record<string, unknown>).hunks;
  if (!Array.isArray(arr)) return null;
  return arr.filter(
    (h): h is DiffHunk =>
      !!h &&
      typeof h === 'object' &&
      typeof (h as DiffHunk).line === 'string' &&
      (h as DiffHunk).type === 'add' ||
      (h as DiffHunk).type === 'remove' ||
      (h as DiffHunk).type === 'equal',
  );
}

function asStats(outputs: unknown): DiffStats | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const s = (outputs as Record<string, unknown>).stats;
  if (!s || typeof s !== 'object') return null;
  const o = s as Record<string, unknown>;
  if (
    typeof o.added === 'number' &&
    typeof o.removed === 'number' &&
    typeof o.unchanged === 'number'
  ) {
    return { added: o.added, removed: o.removed, unchanged: o.unchanged };
  }
  return null;
}

function CodeDiffBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [left, setLeft] = useState('');
  const [right, setRight] = useState('');
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.code_diff',
      toolSlug: toolFullSlug,
      inputs: { left, right, ignore_whitespace: ignoreWhitespace },
    });
    if (result.ok) {
      setState({
        status: 'success',
        hunks: asHunks(result.outputs),
        stats: asStats(result.outputs),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        hunks: null,
        stats: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.hunks === null) return;
    const unified = state.hunks
      .map((h) => `${h.type === 'add' ? '+' : h.type === 'remove' ? '-' : ' '}${h.line}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(unified);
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
  const showOutput = state.status === 'success' && state.hunks !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="code-diff-left">{t('code_diff.left_label')}</Label>
              <Textarea
                id="code-diff-left"
                data-testid="code-diff-left"
                rows={10}
                value={left}
                onChange={(e) => setLeft(e.target.value)}
                placeholder={t('code_diff.left_placeholder')}
                spellCheck={false}
                className="resize-y font-mono text-xs"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="code-diff-right">{t('code_diff.right_label')}</Label>
              <Textarea
                id="code-diff-right"
                data-testid="code-diff-right"
                rows={10}
                value={right}
                onChange={(e) => setRight(e.target.value)}
                placeholder={t('code_diff.right_placeholder')}
                spellCheck={false}
                className="resize-y font-mono text-xs"
              />
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Checkbox
              id="code-diff-ignore-ws"
              data-testid="code-diff-ignore-ws"
              checked={ignoreWhitespace}
              onCheckedChange={(v) => setIgnoreWhitespace(v === true)}
            />
            <div className="space-y-1 leading-none">
              <Label htmlFor="code-diff-ignore-ws" className="cursor-pointer">
                {t('code_diff.ignore_ws_label')}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t('code_diff.ignore_ws_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="code-diff-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <GitCompare className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('code_diff.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="code-diff-error">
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
          {showOutput && state.hunks !== null ? (
            <>
              <div
                data-testid="code-diff-output"
                className="overflow-x-auto rounded-md border bg-muted/20"
              >
                <table className="w-full font-mono text-xs">
                  <tbody>
                    {state.hunks.map((h, i) => {
                      const rowCls =
                        h.type === 'add'
                          ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-100'
                          : h.type === 'remove'
                            ? 'bg-rose-500/10 text-rose-900 dark:text-rose-100'
                            : '';
                      const prefix = h.type === 'add' ? '+' : h.type === 'remove' ? '-' : ' ';
                      return (
                        <tr key={i} className={rowCls} data-testid={`code-diff-row-${i}`} data-type={h.type}>
                          <td className="select-none px-2 py-0.5 text-right text-muted-foreground tabular-nums w-12 border-r">
                            {h.leftLine ?? ''}
                          </td>
                          <td className="select-none px-2 py-0.5 text-right text-muted-foreground tabular-nums w-12 border-r">
                            {h.rightLine ?? ''}
                          </td>
                          <td className="select-none px-2 py-0.5 w-6 text-center border-r font-semibold">
                            {prefix}
                          </td>
                          <td className="px-3 py-0.5 whitespace-pre">{h.line}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="code-diff-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('code_diff.copy_unified_cta')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.stats !== null ? (
                    <>
                      <span
                        data-testid="code-diff-added"
                        className="text-emerald-700 dark:text-emerald-300 font-medium"
                      >
                        {t('code_diff.added_chip', { count: state.stats.added })}
                      </span>
                      <span
                        data-testid="code-diff-removed"
                        className="text-rose-700 dark:text-rose-300 font-medium"
                      >
                        {t('code_diff.removed_chip', { count: state.stats.removed })}
                      </span>
                      <span data-testid="code-diff-unchanged">
                        {t('code_diff.unchanged_chip', { count: state.stats.unchanged })}
                      </span>
                    </>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="code-diff-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="code-diff-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
