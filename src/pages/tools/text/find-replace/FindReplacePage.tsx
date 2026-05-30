// Find and Replace page (TOOL-text.find_replace — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.find_replace` tool. Mounted by the
// shipped-page dispatcher in `src/pages/tools/_shipped/index.ts` which
// the generic `/tools/:category/:slug` route consults before falling
// back to the placeholder shell.
//
// Why a manual Run button (not auto-debounce like character_counter)
// ─────────────────────────────────────────────────────────────────────────
// Counter tools (character_counter / word_counter) auto-run on keystroke
// because each run is a pure read of the current input. find_replace is
// a transformation that the user explicitly composes — they want to
// type the `find` term, type the `replace` term, *then* invoke. Auto-
// running each keystroke would also fire telemetry on every transient
// keystroke (the `replace` field is composed character-by-character),
// which corrupts the `tool.run.completed` counter. Same pattern as
// case_converter.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea `text` + Input `find` + Input `replace` per
//     TOOLS_INVENTORY.json#tools[?tool_id=='text.find_replace'].inputs[].
//   - Two toggles (`regex`, `case_sensitive`) — inventory defaults are
//     `regex=false` / `case_sensitive=true`.
//   - Run button → text-runner.findReplace() — returns
//     `{ text, replacements }`. Replacements count surfaces as a
//     subtitle below the output card (`N replacements made`).
//   - Output card with Copy button (writes to navigator.clipboard,
//     toast on success / failure). Output preserves whitespace
//     (`whitespace-pre-wrap`) so users can see exactly what landed.
//   - Inline error block when the runner returns `ok: false` — covers
//     empty `find` (validation) and invalid regex (validation) cases
//     surfaced by the runner.
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Highlighting matches in-place inside the input textarea — useful
//     UX but a meaningful complexity bump (requires a contenteditable
//     surface + per-match span rendering). Ships in a follow-up
//     TOOL-text.find_replace_v2 iteration if signed off.
//   - Multi-line `replace` (the inventory shape declares `replace` as
//     `text` not `textarea`; users wanting newline replacements can
//     enable regex mode + use `\n`).
//   - Draft/history/favorites/share — Batch 04 + SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — ui-architecture §30
//     follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
// Import the text-runner directly (not via `@/lib/runners`) so this
// page's lazy chunk does NOT drag in the other 12 category runners.
// Same pattern as the other shipped text tools.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory `inputs[3].default = false`. */
const DEFAULT_REGEX = false;
/** Inventory `inputs[4].default = true`. */
const DEFAULT_CASE_SENSITIVE = true;

export interface FindReplacePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function FindReplacePage({ category, tool }: FindReplacePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <FindReplaceBody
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
  output: string | null;
  replacements: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  replacements: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function FindReplaceBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [find, setFind] = useState('');
  const [replace, setReplace] = useState('');
  const [regex, setRegex] = useState(DEFAULT_REGEX);
  const [caseSensitive, setCaseSensitive] = useState(DEFAULT_CASE_SENSITIVE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({
      status: 'running',
      output: null,
      replacements: null,
      errorCode: null,
      errorMessage: null,
      durationMs: null,
    });

    const result = await textRunner.run({
      toolId: 'text.find_replace',
      toolSlug: toolFullSlug,
      inputs: {
        text,
        find,
        replace,
        regex,
        case_sensitive: caseSensitive,
      },
    });

    if (result.ok) {
      const outputText =
        typeof result.outputs.text === 'string' ? result.outputs.text : '';
      const replacementsCount =
        typeof result.outputs.replacements === 'number'
          ? result.outputs.replacements
          : 0;
      setState({
        status: 'success',
        output: outputText,
        replacements: replacementsCount,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        replacements: null,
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
  // Both validation errors from this runner (empty `find`, invalid regex)
  // surface as `VALIDATION_FAILED` with a human-readable `errorMessage`.
  // We render the headline as the shell's validation copy and the
  // runner's message as the description so the user sees *which* field
  // failed (e.g. "'find' must not be empty" or "Invalid regex: …").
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
            <Label htmlFor="find-replace-text">
              {t('find_replace.text_label')}
            </Label>
            <Textarea
              id="find-replace-text"
              data-testid="find-replace-text"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('find_replace.text_placeholder')}
              className="resize-y"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="find-replace-find">
                {t('find_replace.find_label')}
              </Label>
              <Input
                id="find-replace-find"
                data-testid="find-replace-find"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder={t('find_replace.find_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="find-replace-replace">
                {t('find_replace.replace_label')}
              </Label>
              <Input
                id="find-replace-replace"
                data-testid="find-replace-replace"
                value={replace}
                onChange={(e) => setReplace(e.target.value)}
                placeholder={t('find_replace.replace_placeholder')}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="flex items-center gap-2">
              <Switch
                id="find-replace-regex"
                data-testid="find-replace-regex"
                checked={regex}
                onCheckedChange={setRegex}
              />
              <Label htmlFor="find-replace-regex" className="cursor-pointer">
                {t('find_replace.regex_label')}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="find-replace-case-sensitive"
                data-testid="find-replace-case-sensitive"
                checked={caseSensitive}
                onCheckedChange={setCaseSensitive}
              />
              <Label
                htmlFor="find-replace-case-sensitive"
                className="cursor-pointer"
              >
                {t('find_replace.case_sensitive_label')}
              </Label>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {t('find_replace.help')}
          </p>

          <div>
            <Button
              data-testid="find-replace-run"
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
        <Alert variant="destructive" data-testid="find-replace-error">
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
          {state.status === 'success' && state.output !== null ? (
            <>
              <p
                className="text-sm text-muted-foreground"
                data-testid="find-replace-replacements"
              >
                {t('find_replace.replacements_made', {
                  count: state.replacements ?? 0,
                })}
              </p>
              <pre
                data-testid="find-replace-output"
                className="whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="find-replace-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span
                    className="text-xs text-muted-foreground"
                    data-testid="find-replace-duration"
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
              data-testid="find-replace-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
