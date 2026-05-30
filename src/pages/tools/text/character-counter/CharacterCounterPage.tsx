// Character Counter page (TOOL-text.character_counter — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.character_counter` tool. Mounted by
// the shipped-page dispatcher in `src/pages/tools/_shipped/index.ts`
// which the generic `/tools/:category/:slug` route consults before
// falling back to the placeholder shell.
//
// How this differs from `text.word_counter`
// ─────────────────────────────────────────────────────────────────────────
// Word Counter surfaces 6 counts (words / characters / chars-no-spaces /
// sentences / lines / reading-time). Character Counter is the
// byte-aware subset documented in TOOLS_INVENTORY.json#tool_id='text.character_counter':
// only three counts (characters / characters-no-spaces / bytes-utf8) but
// the bytes line is the load-bearing one — character_counter is the
// canonical tool people reach for when they need to validate a string
// against a UTF-8 byte limit (tweet length / SMS / database VARCHAR /
// Postmark subject 998-byte cap / etc).
//
// Why this is its own page (not a Word-Counter variant)
// ─────────────────────────────────────────────────────────────────────────
// The two tools share the same input shape (single textarea), but the
// outputs are intentionally different — Word Counter is reading-oriented
// (how long will this take to read), Character Counter is encoding-oriented
// (how big is this string on the wire). Splitting the pages lets each
// surface land at its own URL with its own SEO copy + per-tool inventory
// row and its own future enhancements (max-byte-limit progress bar /
// per-codepoint-class breakdown / etc) without coupling the two surfaces.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Single textarea (no Select / format picker — character counter
//     takes only a `text` input per TOOLS_INVENTORY).
//   - Auto-counts on every keystroke (sub-millisecond runner; debounced
//     to one telemetry-emitting run per 300ms idle window — same
//     contract as Word Counter).
//   - Counts surfaced as a 3-row labelled grid (characters /
//     characters_no_spaces / bytes_utf8). Uses the output shape
//     returned by `text-runner.characterCounter()`:
//       `{ counts: { characters, characters_no_spaces, bytes_utf8 } }`.
//   - Copy-all button writes the counts as a multi-line key:value string
//     to the clipboard so users can paste into a spec / comment.
//   - Inline error block when the runner returns `ok: false`.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Per-limit progress bars (tweet 280 / SMS 160 / etc). Useful but
//     ships in a follow-up TOOL-text.character_counter_v2 iteration once
//     a clear UX direction is signed off.
//   - Draft/history/favorites/share — Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run, Ctrl+S save) —
//     ui-architecture §30 follow-up.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
// Import the text-runner directly (not via the `@/lib/runners` registry
// barrel) so this page's lazy chunk does NOT drag in the other 12
// category runners. Same pattern as WordCounterPage / CaseConverterPage.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/**
 * The ordered list of count keys the page renders. Order matches the
 * runner's output structure for readability and is locked by the smoke
 * test so a future runner-output reshuffle (or addition) lands here
 * intentionally. Adding a new count: append the key here, add a label
 * key under `tools.character_counter.counts.*` in `en-US/tools.json`,
 * and bump the test's expected length.
 */
const COUNT_KEYS = [
  'characters',
  'characters_no_spaces',
  'bytes_utf8',
] as const;
type CountKey = (typeof COUNT_KEYS)[number];

/** Debounce window for auto-run on keystrokes (ms). Matches Word Counter
 *  so the telemetry pacing is identical across the two counter tools. */
const DEBOUNCE_MS = 300;

export interface CharacterCounterPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CharacterCounterPage({
  category,
  tool,
}: CharacterCounterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CharacterCounterBody
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
      />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

type Counts = Readonly<Record<CountKey, number>>;

const ZERO_COUNTS: Counts = Object.freeze({
  characters: 0,
  characters_no_spaces: 0,
  bytes_utf8: 0,
});

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  counts: Counts;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  counts: ZERO_COUNTS,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function normaliseCounts(raw: unknown): Counts {
  // The runner returns `{ counts: { ... } }` and the dispatch wrapper
  // surfaces the inner object on `result.outputs.counts`. Guard for both
  // shapes so a future runner-output change doesn't crash this page —
  // we'd rather render zeros + an inline note than throw.
  const source =
    raw && typeof raw === 'object'
      ? ((raw as Record<string, unknown>).counts ?? raw)
      : null;
  if (!source || typeof source !== 'object') return ZERO_COUNTS;
  const src = source as Record<string, unknown>;
  const out = { ...ZERO_COUNTS } as Record<CountKey, number>;
  for (const k of COUNT_KEYS) {
    const v = src[k];
    out[k] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  return Object.freeze(out);
}

function CharacterCounterBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  const runForText = useCallback(
    async (value: string) => {
      setState((s) => ({ ...s, status: 'running' }));
      const result = await textRunner.run({
        toolId: 'text.character_counter',
        toolSlug: toolFullSlug,
        inputs: { text: value },
      });
      if (result.ok) {
        setState({
          status: 'success',
          counts: normaliseCounts(result.outputs),
          errorCode: null,
          errorMessage: null,
          durationMs: result.durationMs,
        });
      } else {
        setState({
          status: 'error',
          counts: ZERO_COUNTS,
          errorCode: result.errorCode,
          errorMessage: result.errorMessage,
          durationMs: result.durationMs,
        });
      }
    },
    [toolFullSlug],
  );

  // Debounced auto-run — re-runs the counter `DEBOUNCE_MS` after the
  // user stops typing. The runner is sub-millisecond per call but the
  // telemetry pair emits on every run, so we coalesce here. On mount
  // (`text=''`) the runner still fires once so the counts table shows
  // the canonical zero-state from the runner output (not just the
  // ZERO_COUNTS fallback).
  useEffect(() => {
    const handle = window.setTimeout(() => {
      void runForText(text);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [text, runForText]);

  const copyText = useMemo(() => {
    return COUNT_KEYS.map(
      (k) => `${t(`character_counter.counts.${k}`)}: ${state.counts[k]}`,
    ).join('\n');
  }, [state.counts, t]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(copyText);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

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
            <Label htmlFor="character-counter-text">
              {t('character_counter.text_label')}
            </Label>
            <Textarea
              id="character-counter-text"
              data-testid="character-counter-text"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('character_counter.text_placeholder')}
              className="resize-y"
            />
            <p className="text-xs text-muted-foreground">
              {t('character_counter.text_help')}
            </p>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="character-counter-error">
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
          <dl
            data-testid="character-counter-counts"
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            {COUNT_KEYS.map((k) => (
              <div
                key={k}
                className="rounded-md border bg-muted/30 p-3"
                data-testid={`character-counter-count-${k}`}
              >
                <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {t(`character_counter.counts.${k}`)}
                </dt>
                <dd
                  className="mt-1 text-2xl font-semibold tabular-nums"
                  data-testid={`character-counter-value-${k}`}
                >
                  {state.counts[k].toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              data-testid="character-counter-copy"
              className="gap-2"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('character_counter.copy_counts')}
            </Button>
            {state.durationMs !== null ? (
              <span
                className="text-xs text-muted-foreground"
                data-testid="character-counter-duration"
              >
                {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
              </span>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
