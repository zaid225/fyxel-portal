// Regex Tester page (TOOL-code.regex_tester — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// FIRST shipped consumer of the `code-runner` runner module. The
// css_beautify ship extracted the `code-formatter` chunk; this ship does
// the same for `code-runner`. Once landed, the runner becomes its own
// chunk in the Vite manifest and every subsequent code-runner-backed tool
// (regex_to_english, curl_converter, json_to_zod, chmod_calculator,
// cron_generator, gitignore_generator, html_to_jsx, jsx_to_html,
// css_to_tailwind, code_diff, …) amortises to zero shared-chunk delta.
//
// Why a regex-tester is structurally different from a formatter page
// ─────────────────────────────────────────────────────────────────────────
// The code-formatter family returns a single `code: string` output, so
// CssBeautifyPage / SqlFormatPage can pipe `code` into a `<pre>` and show
// numeric chips next to it. The regex_tester runner returns
//   { count: number, matches: { match, index, groups, named }[] }
// — a list of structured records, not a code blob. The output shape here
// is a "matches list" card with per-match rows showing index, match text,
// positional groups, and named groups. The Copy action copies the matches
// as JSON (deterministic, the same shape downstream tools / shell
// integrations can consume).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Inputs: `regex` (textarea — patterns can be long), `flags` (text
//     input — defaults to 'g' per inventory), `text` (textarea — the
//     subject).
//   - Test button → dispatches to `codeRunner` with tool_id
//     `code.regex_tester`.
//   - Output card: count chip + flags-echo chip + duration + bytes; below
//     that a scrollable list of match rows (index + match + group cells +
//     named-group cells). Empty-result (zero matches) renders an
//     "X matches" chip with `count=0` and a "no matches" inline note —
//     NOT an error (a successful regex test that finds nothing is a real
//     answer).
//   - Inline error block for VALIDATION_FAILED:
//       - missing `regex` (empty input)
//       - missing `text` (empty input)
//       - invalid regex syntax ("Invalid regex: …")
//
// Runner contract pins (`src/lib/runners/code-runner.ts:531-566`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required `regex: string` (TYPE check only — missing key →
//      `VALIDATION_FAILED`; empty string slips through the runner and
//      would return 1-per-position empty matches, which is never what a
//      user wants. The page therefore short-circuits on empty regex /
//      empty text BEFORE invoking the runner and surfaces the same
//      `VALIDATION_FAILED` shape the runner would emit for a missing key.
//      Pins the UX invariant without weakening the runner contract.).
//   2. Required `text: string` (same type-only contract as `regex`; the
//      page guards empty-text identically).
//   3. `flags: string` (default `'g'`). Forwarded to `new RegExp(regex, flags)`.
//   4. Invalid pattern (syntax error in `regex`) → `VALIDATION_FAILED` with
//      message starting `"Invalid regex: "`.
//   5. With the `g` flag: returns ALL matches via `text.matchAll(re)`.
//      Without `g`: returns the first match (or empty list).
//   6. Output shape: `{ count: number, matches: { match, index, groups, named }[] }`.
//      `groups` is the positional capture-group array (entries can be
//      `undefined` for unmatched optional groups); `named` is an
//      object of `(?<name>…)` named-group captures.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_FLAGS = 'g';

interface RegexMatchRow {
  match: string;
  index: number;
  groups: (string | undefined)[];
  named: Record<string, string | undefined>;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  matches: RegexMatchRow[] | null;
  count: number | null;
  flagsEcho: string | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  matches: null,
  count: null,
  flagsEcho: null,
  byteSize: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

export interface RegexTesterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function RegexTesterPage({ category, tool }: RegexTesterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <RegexTesterBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

function readCount(outputs: unknown): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>).count;
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function readMatches(outputs: unknown): RegexMatchRow[] {
  if (!outputs || typeof outputs !== 'object') return [];
  const raw = (outputs as Record<string, unknown>).matches;
  if (!Array.isArray(raw)) return [];
  const rows: RegexMatchRow[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const rec = m as Record<string, unknown>;
    const match = typeof rec.match === 'string' ? rec.match : '';
    const index = typeof rec.index === 'number' && Number.isFinite(rec.index) ? rec.index : 0;
    const groups: (string | undefined)[] = Array.isArray(rec.groups)
      ? rec.groups.map((g) => (typeof g === 'string' ? g : g === undefined ? undefined : String(g)))
      : [];
    const namedRaw = rec.named && typeof rec.named === 'object' ? (rec.named as Record<string, unknown>) : {};
    const named: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(namedRaw)) {
      named[k] = typeof v === 'string' ? v : v === undefined ? undefined : String(v);
    }
    rows.push({ match, index, groups, named });
  }
  return rows;
}

function byteSize(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value ?? null)).length;
  } catch {
    return 0;
  }
}

function RegexTesterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [regex, setRegex] = useState('');
  const [flags, setFlags] = useState(DEFAULT_FLAGS);
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    // UX guard: empty pattern or empty subject text are never useful
    // queries — the runner would happily run them but return
    // position-matches (empty regex) or zero matches (empty text). Both
    // would confuse users more than the inline error does. Short-circuit
    // with the same VALIDATION_FAILED shape so the error UI is uniform
    // with runner-side rejections.
    if (regex.length === 0) {
      setState({
        ...INITIAL,
        status: 'error',
        errorCode: 'VALIDATION_FAILED',
        errorMessage: "Input 'regex' must not be empty",
      });
      return;
    }
    if (text.length === 0) {
      setState({
        ...INITIAL,
        status: 'error',
        errorCode: 'VALIDATION_FAILED',
        errorMessage: "Input 'text' must not be empty",
      });
      return;
    }

    const result = await codeRunner.run({
      toolId: 'code.regex_tester',
      toolSlug: toolFullSlug,
      inputs: { regex, flags, text },
    });

    if (result.ok) {
      const matches = readMatches(result.outputs);
      setState({
        status: 'success',
        matches,
        count: readCount(result.outputs) ?? matches.length,
        flagsEcho: flags,
        byteSize: byteSize(matches),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        matches: null,
        count: null,
        flagsEcho: null,
        byteSize: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.matches === null) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(state.matches, null, 2));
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

  const hasResult = state.status === 'success' && state.matches !== null;
  const matches = state.matches ?? [];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="regex-tester-pattern">{t('regex_tester.regex_label')}</Label>
            <Textarea
              id="regex-tester-pattern"
              data-testid="regex-tester-pattern"
              rows={2}
              value={regex}
              onChange={(e) => setRegex(e.target.value)}
              placeholder={t('regex_tester.regex_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('regex_tester.regex_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="regex-tester-flags">{t('regex_tester.flags_label')}</Label>
            <Input
              id="regex-tester-flags"
              data-testid="regex-tester-flags"
              value={flags}
              onChange={(e) => setFlags(e.target.value)}
              placeholder={t('regex_tester.flags_placeholder')}
              spellCheck={false}
              className="w-32 font-mono text-sm"
              maxLength={10}
            />
            <p className="text-xs text-muted-foreground">{t('regex_tester.flags_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="regex-tester-text">{t('regex_tester.text_label')}</Label>
            <Textarea
              id="regex-tester-text"
              data-testid="regex-tester-text"
              rows={10}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('regex_tester.text_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('regex_tester.text_help')}</p>
          </div>
          <div>
            <Button
              data-testid="regex-tester-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('regex_tester.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="regex-tester-error">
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
          {hasResult ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.count !== null ? (
                    <span data-testid="regex-tester-count">
                      {t('regex_tester.count', { count: state.count })}
                    </span>
                  ) : null}
                  {state.flagsEcho !== null ? (
                    <span data-testid="regex-tester-flags-chip">
                      {t('regex_tester.flags_chip', { flags: state.flagsEcho })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="regex-tester-bytes">
                      {t('regex_tester.bytes', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="regex-tester-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="regex-tester-copy"
                  className="gap-2"
                  disabled={matches.length === 0}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
              </div>
              {matches.length > 0 ? (
                <ul
                  data-testid="regex-tester-matches"
                  className="max-h-[32rem] space-y-2 overflow-auto rounded-md border bg-muted/30 p-3"
                >
                  {matches.map((m, i) => {
                    const namedEntries = Object.entries(m.named);
                    return (
                      <li
                        key={`${m.index}-${i}`}
                        data-testid={`regex-tester-match-${i}`}
                        className="rounded-sm border border-border/60 bg-background/60 p-2 text-sm font-mono"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="text-xs text-muted-foreground">
                            {t('regex_tester.match_index', { index: m.index })}
                          </span>
                        </div>
                        <pre className="mt-1 whitespace-pre-wrap break-words text-foreground">
                          {m.match}
                        </pre>
                        {m.groups.length > 0 ? (
                          <div
                            className="mt-2 space-y-1"
                            data-testid={`regex-tester-match-${i}-groups`}
                          >
                            <div className="text-xs uppercase tracking-wide text-muted-foreground">
                              {t('regex_tester.groups_label')}
                            </div>
                            <ol className="list-decimal space-y-0.5 pl-5 text-xs">
                              {m.groups.map((g, gi) => (
                                <li key={gi} className="break-words">
                                  {g === undefined ? (
                                    <span className="italic text-muted-foreground">
                                      {t('regex_tester.group_undefined')}
                                    </span>
                                  ) : (
                                    g
                                  )}
                                </li>
                              ))}
                            </ol>
                          </div>
                        ) : null}
                        {namedEntries.length > 0 ? (
                          <div
                            className="mt-2 space-y-1"
                            data-testid={`regex-tester-match-${i}-named`}
                          >
                            <div className="text-xs uppercase tracking-wide text-muted-foreground">
                              {t('regex_tester.named_label')}
                            </div>
                            <ul className="space-y-0.5 text-xs">
                              {namedEntries.map(([k, v]) => (
                                <li key={k} className="break-words">
                                  <span className="text-muted-foreground">{k}:</span>{' '}
                                  {v === undefined ? (
                                    <span className="italic text-muted-foreground">
                                      {t('regex_tester.group_undefined')}
                                    </span>
                                  ) : (
                                    v
                                  )}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p
                  data-testid="regex-tester-no-matches"
                  className="text-sm text-muted-foreground"
                >
                  {t('regex_tester.no_matches')}
                </p>
              )}
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="regex-tester-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
