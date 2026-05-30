// Text Diff page (TOOL-text.text_diff — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.text_diff` tool. Mounted by the
// shipped-page dispatcher in `src/pages/tools/_shipped/index.ts`, which
// the generic `/tools/:category/:slug` route consults before falling
// back to the placeholder shell.
//
// Why a manual Run button (not auto-debounce like character_counter)
// ─────────────────────────────────────────────────────────────────────────
// Counter tools auto-run on keystroke because each run is a pure read
// of one input. text_diff is a transformation over TWO independently
// composed textareas; users typically paste both sides, then invoke.
// Auto-running on every keystroke would (a) thrash the O(m·n) LCS DP
// on partial input and (b) corrupt the `tool.run.completed` counter by
// emitting telemetry mid-compose. Same Run-button pattern as
// case_converter and find_replace.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Two textareas (`text_a`, `text_b`) per
//     TOOLS_INVENTORY.json#tool_id=='text.text_diff'.inputs[].
//   - Run button → text-runner.textDiff() — returns
//     `{ diff: DiffLine[], additions, deletions, unchanged }` where
//     `DiffLine = { type: 'eq' | 'add' | 'del', line: string }`.
//   - Summary row above the diff body: A→B additions / deletions /
//     unchanged counts, sourced verbatim from the runner output.
//   - Diff body rendered as a single column of monospaced lines, each
//     prefixed with `+`/`-`/` ` and colored via Tailwind tokens
//     (`bg-emerald-500/10` for adds, `bg-rose-500/10` for dels,
//     no background for equals). Color tokens are theme-token-driven
//     so dark mode flips automatically.
//   - Copy button writes the unified diff (`+`/`-`/` ` prefixed lines)
//     to the clipboard so users can paste into a PR comment / brief.
//   - Inline error block when the runner returns `ok: false` — covers
//     the two server-side conditions the runner surfaces:
//       (a) missing required inputs → VALIDATION_FAILED
//       (b) inputs >2000×2000 lines → VALIDATION_FAILED with a
//           "Use the server runner" message
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Side-by-side two-column view — the inventory description mentions
//     "side-by-side OR unified" but the unified column ships first; a
//     follow-up TOOL-text.text_diff_v2 iteration adds the toggle when
//     designers sign off on the column layout.
//   - Word-level / character-level diff inside an unchanged line — the
//     LCS runner is line-level only by design.
//   - Draft/history/favorites/share/embed — Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — ui-architecture §30 follow-up.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
// Import the text-runner directly (not via `@/lib/runners`) so this
// page's lazy chunk does NOT drag in the other 12 category runners.
// Same pattern as the other shipped text tools.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface DiffLine {
  type: 'eq' | 'add' | 'del';
  line: string;
}

export interface TextDiffPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextDiffPage({ category, tool }: TextDiffPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TextDiffBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  diff: DiffLine[];
  additions: number;
  deletions: number;
  unchanged: number;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  diff: [],
  additions: 0,
  deletions: 0,
  unchanged: 0,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function normaliseDiffLines(raw: unknown): DiffLine[] {
  // Defensive — the runner always returns an array of objects with
  // `type` and `line`, but a future runner-output change shouldn't
  // crash this page. Skip malformed entries and keep going so the
  // visible output degrades to "fewer lines" rather than a blank card.
  if (!Array.isArray(raw)) return [];
  const out: DiffLine[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    const type = e.type;
    const line = e.line;
    if (
      (type === 'eq' || type === 'add' || type === 'del') &&
      typeof line === 'string'
    ) {
      out.push({ type, line });
    }
  }
  return out;
}

function asNumberOrZero(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function TextDiffBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [textA, setTextA] = useState('');
  const [textB, setTextB] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      diff: [],
      additions: 0,
      deletions: 0,
      unchanged: 0,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await textRunner.run({
      toolId: 'text.text_diff',
      toolSlug: toolFullSlug,
      inputs: { text_a: textA, text_b: textB },
    });

    if (result.ok) {
      const out = result.outputs;
      setState({
        status: 'success',
        diff: normaliseDiffLines(out.diff),
        additions: asNumberOrZero(out.additions),
        deletions: asNumberOrZero(out.deletions),
        unchanged: asNumberOrZero(out.unchanged),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        diff: [],
        additions: 0,
        deletions: 0,
        unchanged: 0,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  const unifiedText = useMemo(() => {
    return state.diff
      .map((d) => {
        const prefix = d.type === 'add' ? '+' : d.type === 'del' ? '-' : ' ';
        return `${prefix} ${d.line}`;
      })
      .join('\n');
  }, [state.diff]);

  async function handleCopy() {
    if (state.diff.length === 0) return;
    try {
      await navigator.clipboard.writeText(unifiedText);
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="text-diff-text-a">
                {t('text_diff.text_a_label')}
              </Label>
              <Textarea
                id="text-diff-text-a"
                data-testid="text-diff-text-a"
                rows={10}
                value={textA}
                onChange={(e) => setTextA(e.target.value)}
                placeholder={t('text_diff.text_a_placeholder')}
                className="resize-y font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="text-diff-text-b">
                {t('text_diff.text_b_label')}
              </Label>
              <Textarea
                id="text-diff-text-b"
                data-testid="text-diff-text-b"
                rows={10}
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                placeholder={t('text_diff.text_b_placeholder')}
                className="resize-y font-mono text-sm"
              />
            </div>
          </div>

          <p className="text-xs text-muted-foreground">{t('text_diff.help')}</p>

          <div>
            <Button
              data-testid="text-diff-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="text-diff-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.diff.length > 0 ? (
            <>
              <dl
                data-testid="text-diff-summary"
                className="grid grid-cols-3 gap-3"
              >
                <div
                  className="rounded-md border bg-emerald-500/5 p-3"
                  data-testid="text-diff-summary-additions"
                >
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t('text_diff.summary.additions')}
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {state.additions.toLocaleString()}
                  </dd>
                </div>
                <div
                  className="rounded-md border bg-rose-500/5 p-3"
                  data-testid="text-diff-summary-deletions"
                >
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t('text_diff.summary.deletions')}
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {state.deletions.toLocaleString()}
                  </dd>
                </div>
                <div
                  className="rounded-md border bg-muted/30 p-3"
                  data-testid="text-diff-summary-unchanged"
                >
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {t('text_diff.summary.unchanged')}
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold tabular-nums text-muted-foreground">
                    {state.unchanged.toLocaleString()}
                  </dd>
                </div>
              </dl>

              <div
                data-testid="text-diff-output"
                className="overflow-auto rounded-md border bg-muted/20 font-mono text-sm"
              >
                {state.diff.map((d, idx) => {
                  const prefix =
                    d.type === 'add' ? '+' : d.type === 'del' ? '-' : ' ';
                  const bg =
                    d.type === 'add'
                      ? 'bg-emerald-500/10'
                      : d.type === 'del'
                        ? 'bg-rose-500/10'
                        : '';
                  const fg =
                    d.type === 'add'
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : d.type === 'del'
                        ? 'text-rose-700 dark:text-rose-300'
                        : '';
                  return (
                    <div
                      key={idx}
                      data-testid={`text-diff-line-${idx}`}
                      data-line-type={d.type}
                      className={`flex gap-2 whitespace-pre-wrap break-words px-3 py-0.5 ${bg} ${fg}`}
                    >
                      <span aria-hidden="true" className="select-none opacity-60">
                        {prefix}
                      </span>
                      <span className="flex-1">{d.line || ' '}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="text-diff-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('text_diff.copy_unified')}
                </Button>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="text-diff-duration"
                  >
                    {t('shell.duration_ms', {
                      ms: Math.round(state.durationMs),
                    })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="text-diff-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
