// Markdown to HTML page (TOOL-text.markdown_to_html — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.markdown_to_html` tool. Mounted by the
// shipped-page dispatcher in `src/pages/tools/_shipped/index.ts`, which
// the generic `/tools/:category/:slug` route consults before falling back
// to the placeholder shell.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Markdown <Textarea> for the source input.
//   - Three boolean toggles (Switch): GFM, breaks, sanitize. Defaults
//     mirror `TOOLS_INVENTORY.json#tool_id='text.markdown_to_html'` and
//     the runner: gfm=true, breaks=false, sanitize=true. The "sanitize"
//     toggle is deliberately visible (instead of locked-on) so power
//     users who want to render trusted markdown into a CMS that has its
//     own sanitizer can opt out — but the help copy warns about it.
//   - Render button → dispatches to the shared `text-runner` via direct
//     module import (not the registry barrel, same chunk-size pattern
//     as the other shipped text pages).
//   - Output card with TWO tabs:
//       1. "Preview" — renders the sanitized HTML into a `prose` div so
//          users can sanity-check what they'd get on a real page.
//       2. "HTML source" — `<pre>` block with the raw HTML string and a
//          Copy button.
//   - Inline error block when the runner returns `ok: false`
//     (VALIDATION_FAILED for empty input or input > MAX_MARKDOWN_LENGTH).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Real-time on-keystroke preview (debounced). The runner is fast but
//     the marked+dompurify path on a 50KB markdown blob can spike a few
//     ms; we want users to "Render" explicitly so the run is a clear
//     telemetry event tied to user intent (matches the other library-
//     gated converters). A debounced auto-render is a follow-up if usage
//     telemetry shows users smashing Render every keystroke.
//   - Custom-tag/attribute allowlist for DOMPurify. The default profile
//     is appropriate for 99% of markdown content (tables, lists, code,
//     links, basic inline formatting). A custom-allowlist UI is a P2
//     follow-up for power users with embed needs.
//   - Draft/history/favorites/share/embed/bulk action bar — Batch 04 +
//     SHARING-01 (phase-2c universal share-link primitive).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
// Import the text-runner directly (not via the `@/lib/runners` registry
// barrel) so this page's lazy chunk does NOT drag in the other 12
// category runners. Same chunk-size pattern the other text pages use.
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/** Inventory `inputs[0].max_length` mirror — keep aligned with the runner's MAX_MARKDOWN_LENGTH. */
const MAX_MARKDOWN_LENGTH = 500_000;

/** Inventory defaults — keep aligned with `TOOLS_INVENTORY.json#tool_id='text.markdown_to_html'` and the runner. */
const DEFAULT_GFM = true;
const DEFAULT_BREAKS = false;
const DEFAULT_SANITIZE = true;

export interface MarkdownToHtmlPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function MarkdownToHtmlPage({ category, tool }: MarkdownToHtmlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <MarkdownToHtmlBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  html: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  html: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function MarkdownToHtmlBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [gfm, setGfm] = useState<boolean>(DEFAULT_GFM);
  const [breaks, setBreaks] = useState<boolean>(DEFAULT_BREAKS);
  const [sanitize, setSanitize] = useState<boolean>(DEFAULT_SANITIZE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', html: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await textRunner.run({
      toolId: 'text.markdown_to_html',
      toolSlug: toolFullSlug,
      inputs: { text, gfm, breaks, sanitize },
    });

    if (result.ok) {
      const html = typeof result.outputs.html === 'string' ? result.outputs.html : '';
      setState({
        status: 'success',
        html,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        html: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.html === null) return;
    try {
      await navigator.clipboard.writeText(state.html);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const isOverLimit = text.length > MAX_MARKDOWN_LENGTH;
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
            <Label htmlFor="markdown-to-html-text">{t('markdown_to_html.text_label')}</Label>
            <Textarea
              id="markdown-to-html-text"
              data-testid="markdown-to-html-text"
              rows={12}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('markdown_to_html.text_placeholder')}
              className="resize-y font-mono text-sm"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <p>{t('markdown_to_html.text_help', { max: MAX_MARKDOWN_LENGTH.toLocaleString() })}</p>
              <p data-testid="markdown-to-html-length">
                {t('markdown_to_html.length', { chars: text.length.toLocaleString() })}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <ToggleRow
              id="markdown-to-html-gfm"
              testId="markdown-to-html-gfm"
              label={t('markdown_to_html.gfm_label')}
              help={t('markdown_to_html.gfm_help')}
              checked={gfm}
              onCheckedChange={setGfm}
            />
            <ToggleRow
              id="markdown-to-html-breaks"
              testId="markdown-to-html-breaks"
              label={t('markdown_to_html.breaks_label')}
              help={t('markdown_to_html.breaks_help')}
              checked={breaks}
              onCheckedChange={setBreaks}
            />
            <ToggleRow
              id="markdown-to-html-sanitize"
              testId="markdown-to-html-sanitize"
              label={t('markdown_to_html.sanitize_label')}
              help={t('markdown_to_html.sanitize_help')}
              checked={sanitize}
              onCheckedChange={setSanitize}
            />
          </div>

          <div>
            <Button
              data-testid="markdown-to-html-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning || text.length === 0 || isOverLimit}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('markdown_to_html.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="markdown-to-html-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words">{state.errorMessage}</AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.html !== null ? (
            <Tabs defaultValue="preview">
              <TabsList>
                <TabsTrigger value="preview" data-testid="markdown-to-html-tab-preview">
                  {t('markdown_to_html.preview_heading')}
                </TabsTrigger>
                <TabsTrigger value="source" data-testid="markdown-to-html-tab-source">
                  {t('markdown_to_html.source_heading')}
                </TabsTrigger>
              </TabsList>
              <TabsContent value="preview">
                <div
                  data-testid="markdown-to-html-preview"
                  className="prose prose-sm max-w-none rounded-md border bg-muted/20 p-4 dark:prose-invert"
                  // The output here is either DOMPurify-sanitized (sanitize=true)
                  // or explicitly opted out by the user via the toggle. Either
                  // way the render is the user's own input rendered for them
                  // — we don't store it or show it to other users. The
                  // toggle's help copy makes the off-state risk explicit.
                  // eslint-disable-next-line react/no-danger
                  dangerouslySetInnerHTML={{ __html: state.html }}
                />
              </TabsContent>
              <TabsContent value="source">
                <pre
                  data-testid="markdown-to-html-source"
                  className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 font-mono text-xs leading-relaxed"
                >
                  {state.html}
                </pre>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopy}
                    data-testid="markdown-to-html-copy"
                    className="gap-2"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('markdown_to_html.copy_html')}
                  </Button>
                  {state.durationMs !== null ? (
                    <span
                      className="text-xs text-muted-foreground"
                      data-testid="markdown-to-html-duration"
                    >
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </TabsContent>
            </Tabs>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="markdown-to-html-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

interface ToggleRowProps {
  id: string;
  testId: string;
  label: string;
  help: string;
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}

function ToggleRow({ id, testId, label, help, checked, onCheckedChange }: ToggleRowProps) {
  return (
    <div className="space-y-2 rounded-md border bg-card p-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id} className="cursor-pointer">
          {label}
        </Label>
        <Switch
          id={id}
          data-testid={testId}
          checked={checked}
          onCheckedChange={onCheckedChange}
        />
      </div>
      <p className="text-xs text-muted-foreground">{help}</p>
    </div>
  );
}
