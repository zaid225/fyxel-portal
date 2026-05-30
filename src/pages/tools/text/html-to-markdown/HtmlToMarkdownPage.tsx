// HTML to Markdown page (TOOL-text.html_to_markdown — phase-5-tool-builds-p1).
//
// Thin UI on top of the freshly-promoted `text.html_to_markdown` runner
// (lazy-imports `turndown` ~50 KB on first run; cached module on subsequent
// runs). Same lazy-import-inside-handler pattern js_beautify proved for
// code-formatter and qr_code_generator proved for generators-runner — this
// is the THIRD library wire-in to use the pattern, and the FIRST to exercise
// the text-runner's async-handler widening (dispatcher now `await`s handler
// return values).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`html`, 8 rows mono font) for the HTML input.
//   - 3 `<Select>` controls in a responsive 3-col grid:
//       heading_style: setext | atx (default atx — modern hash-prefix)
//       bullet_list_marker: - | + | * (default -)
//       code_block_style: fenced | indented (default fenced)
//   - Run button → dispatches to `text-runner` (which awaits the lazy
//     turndown import inside the handler).
//   - Output: <pre> Markdown block, Copy button, char-count chip, byte
//     chip, duration chip.
//   - Inline destructive <Alert> for VALIDATION_FAILED / HANDLER_THREW.
//
// Runner contract pins (`src/lib/runners/text-runner.ts:htmlToMarkdown`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `html: string`. Missing → VALIDATION_FAILED (note:
//      empty string is accepted per text-runner's lenient requireString).
//   2. heading_style ∈ {'setext', 'atx'} default 'atx'.
//   3. bullet_list_marker ∈ {'-', '+', '*'} default '-'.
//   4. code_block_style ∈ {'indented', 'fenced'} default 'fenced'.
//   5. em_delimiter, strong_delimiter, link_style — exposed by the runner
//      but not surfaced in the UI (default `_` / `**` / inlined covers
//      99% of cases). The runner still accepts overrides if a future
//      bulk-config UI wants to expose them.
//   6. Output: { text: string, byte_size: number, char_count: number }.
//      Page reads all three (text into the <pre>, chars + bytes into
//      chips).
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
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
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const HEADING_OPTIONS = ['atx', 'setext'] as const;
type HeadingStyle = (typeof HEADING_OPTIONS)[number];
const DEFAULT_HEADING: HeadingStyle = 'atx';

const BULLET_OPTIONS = ['-', '+', '*'] as const;
type BulletMarker = (typeof BULLET_OPTIONS)[number];
const DEFAULT_BULLET: BulletMarker = '-';

const CODE_BLOCK_OPTIONS = ['fenced', 'indented'] as const;
type CodeBlockStyle = (typeof CODE_BLOCK_OPTIONS)[number];
const DEFAULT_CODE_BLOCK: CodeBlockStyle = 'fenced';

export interface HtmlToMarkdownPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HtmlToMarkdownPage({ category, tool }: HtmlToMarkdownPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HtmlToMarkdownBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  charCount: number | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  charCount: null,
  byteSize: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function HtmlToMarkdownBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState('');
  const [headingStyle, setHeadingStyle] = useState<HeadingStyle>(DEFAULT_HEADING);
  const [bulletMarker, setBulletMarker] = useState<BulletMarker>(DEFAULT_BULLET);
  const [codeBlockStyle, setCodeBlockStyle] = useState<CodeBlockStyle>(DEFAULT_CODE_BLOCK);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await textRunner.run({
      toolId: 'text.html_to_markdown',
      toolSlug: toolFullSlug,
      inputs: {
        html,
        heading_style: headingStyle,
        bullet_list_marker: bulletMarker,
        code_block_style: codeBlockStyle,
      },
    });

    if (result.ok) {
      setState({
        status: 'success',
        output: readString(result.outputs, 'text'),
        charCount: readNumber(result.outputs, 'char_count'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        charCount: null,
        byteSize: null,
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

  const showOutput = state.status === 'success' && state.output !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="html-to-markdown-html">{t('html_to_markdown.html_label')}</Label>
            <Textarea
              id="html-to-markdown-html"
              data-testid="html-to-markdown-html"
              rows={8}
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              placeholder={t('html_to_markdown.html_placeholder')}
              spellCheck={false}
              className="resize-y font-mono"
            />
            <p className="text-xs text-muted-foreground">{t('html_to_markdown.html_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="html-to-markdown-heading">
                {t('html_to_markdown.heading_style_label')}
              </Label>
              <Select
                value={headingStyle}
                onValueChange={(v) => setHeadingStyle(v as HeadingStyle)}
              >
                <SelectTrigger
                  id="html-to-markdown-heading"
                  data-testid="html-to-markdown-heading"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HEADING_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`html_to_markdown.heading_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('html_to_markdown.heading_style_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="html-to-markdown-bullet">
                {t('html_to_markdown.bullet_marker_label')}
              </Label>
              <Select
                value={bulletMarker}
                onValueChange={(v) => setBulletMarker(v as BulletMarker)}
              >
                <SelectTrigger
                  id="html-to-markdown-bullet"
                  data-testid="html-to-markdown-bullet"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BULLET_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`html_to_markdown.bullet_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('html_to_markdown.bullet_marker_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="html-to-markdown-codeblock">
                {t('html_to_markdown.code_block_label')}
              </Label>
              <Select
                value={codeBlockStyle}
                onValueChange={(v) => setCodeBlockStyle(v as CodeBlockStyle)}
              >
                <SelectTrigger
                  id="html-to-markdown-codeblock"
                  data-testid="html-to-markdown-codeblock"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CODE_BLOCK_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`html_to_markdown.code_block_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('html_to_markdown.code_block_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="html-to-markdown-run"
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
        <Alert variant="destructive" data-testid="html-to-markdown-error">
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
          {showOutput && state.output !== null ? (
            <>
              <pre
                data-testid="html-to-markdown-output"
                aria-label={t('html_to_markdown.output_aria')}
                className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono"
              >
                {state.output}
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="html-to-markdown-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.charCount !== null ? (
                    <span data-testid="html-to-markdown-chars">
                      {t('html_to_markdown.chars_chip', { count: state.charCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="html-to-markdown-bytes">
                      {t('html_to_markdown.bytes_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="html-to-markdown-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="html-to-markdown-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
