// Text to Slug page (TOOL-text.text_to_slug — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.text_to_slug` tool. Mounted by the
// shipped-page dispatcher in `src/pages/tools/_shipped/index.ts` which
// the generic `/tools/:category/:slug` route consults before falling
// back to the placeholder shell.
//
// Why auto-debounce (not a manual Run button like find_replace)
// ─────────────────────────────────────────────────────────────────────────
// Slug generation is idempotent and non-destructive — every render of
// the result is just a deterministic transform of the current input
// pair (text + separator). Users compose by iterating: type a word,
// see the slug morph, tweak the separator. Auto-running on every
// keystroke (300ms debounce) matches that mental model and the
// character_counter / word_counter pattern. The runner is
// sub-millisecond per call; the telemetry pair coalesces to one
// emit per idle window via the debounce.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea `text` (single multi-line input — users often paste
//     headlines or paragraphs and want the first line slugified).
//   - Input `separator` (single-char-ish, default '-'). The runner
//     accepts any string and de-duplicates consecutive separators,
//     so '_' / '.' / '+' all work.
//   - Output card: single-line monospace slug + Copy button. Uses
//     `whitespace-pre-wrap` to surface long slugs across multiple
//     visual lines.
//   - Inline error block when the runner returns `ok: false`.
//     (Runner only throws VALIDATION_FAILED when `text` is non-string,
//     which the page never passes — but we keep the error branch
//     to defend against a future runner-contract change.)
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Multiple-slug-per-line mode (one slug per input line). Useful
//     for batch URL planning but ships in a follow-up
//     TOOL-text.text_to_slug_batch iteration.
//   - Live-preview reserved-word warnings (admin / api / etc).
//   - Draft/history/favorites/share — Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+C copy) — ui-architecture §30 follow-up.

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
// Import the text-runner directly (not via `@/lib/runners`) so this
// page's lazy chunk does NOT drag in the other 12 category runners —
// same pattern as the other shipped text tools.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory `inputs[1].default = '-'` (mirrors the runner's `asString` fallback). */
const DEFAULT_SEPARATOR = '-';

/** Debounce window for auto-run on keystrokes (ms). Matches Character
 *  Counter + Word Counter so telemetry pacing is identical across the
 *  three auto-run text tools. */
const DEBOUNCE_MS = 300;

export interface TextToSlugPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function TextToSlugPage({ category, tool }: TextToSlugPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <TextToSlugBody
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
      />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  slug: string;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  slug: '',
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function TextToSlugBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [separator, setSeparator] = useState(DEFAULT_SEPARATOR);
  const [state, setState] = useState<RunState>(INITIAL);

  const runForInputs = useCallback(
    async (textValue: string, separatorValue: string) => {
      setState((s) => ({ ...s, status: 'running' }));
      const result = await textRunner.run({
        toolId: 'text.text_to_slug',
        toolSlug: toolFullSlug,
        inputs: { text: textValue, separator: separatorValue },
      });
      if (result.ok) {
        const slug =
          typeof result.outputs.slug === 'string' ? result.outputs.slug : '';
        setState({
          status: 'success',
          slug,
          errorCode: null,
          errorMessage: null,
          durationMs: result.durationMs,
        });
      } else {
        setState({
          status: 'error',
          slug: '',
          errorCode: result.errorCode,
          errorMessage: result.errorMessage,
          durationMs: result.durationMs,
        });
      }
    },
    [toolFullSlug],
  );

  // Debounced auto-run — re-slugifies `DEBOUNCE_MS` after the user
  // stops typing in either input. The runner is sub-millisecond per
  // call but the telemetry pair emits on every run, so we coalesce
  // here. On mount (`text=''`) the runner still fires once so the
  // output panel shows the canonical zero-state from the runner.
  useEffect(() => {
    const handle = window.setTimeout(() => {
      void runForInputs(text, separator);
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [text, separator, runForInputs]);

  async function handleCopy() {
    if (!state.slug) return;
    try {
      await navigator.clipboard.writeText(state.slug);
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
            <Label htmlFor="text-to-slug-text">
              {t('text_to_slug.text_label')}
            </Label>
            <Textarea
              id="text-to-slug-text"
              data-testid="text-to-slug-text"
              rows={6}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('text_to_slug.text_placeholder')}
              className="resize-y"
            />
          </div>

          <div className="space-y-2 sm:max-w-xs">
            <Label htmlFor="text-to-slug-separator">
              {t('text_to_slug.separator_label')}
            </Label>
            <Input
              id="text-to-slug-separator"
              data-testid="text-to-slug-separator"
              value={separator}
              onChange={(e) => setSeparator(e.target.value)}
              placeholder={DEFAULT_SEPARATOR}
              maxLength={4}
            />
            <p className="text-xs text-muted-foreground">
              {t('text_to_slug.separator_help')}
            </p>
          </div>

          <p className="text-xs text-muted-foreground">
            {t('text_to_slug.help')}
          </p>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="text-to-slug-error">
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
        <CardContent className="space-y-3">
          {state.slug ? (
            <pre
              data-testid="text-to-slug-output"
              className="whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono"
            >
              {state.slug}
            </pre>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="text-to-slug-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleCopy}
              disabled={!state.slug}
              data-testid="text-to-slug-copy"
              className="gap-2"
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              {t('shell.copy_output')}
            </Button>
            {state.durationMs !== null ? (
              <span
                className="text-xs text-muted-foreground"
                data-testid="text-to-slug-duration"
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
