// Markdown Preview page (TOOL-code.markdown_preview — phase-5-tool-builds-p1).
//
// Thin UI on the freshly-promoted `code-runner.markdownPreview` handler.
// Lazy-imports marked + dompurify (both already in node_modules from
// text-runner's markdown_to_html wire-in — near-zero new bundle weight).
//
// Runner contract (`src/lib/runners/code-runner.ts:markdownPreview`):
//   - Required `markdown: string`. Missing → VALIDATION_FAILED.
//   - Optional booleans `allow_images` (default true) + `allow_links` (default true).
//   - Output: `{ html, byte_size, char_count }`. The HTML is dompurify-sanitized
//     so it's safe to render via dangerouslySetInnerHTML.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Eye } from 'lucide-react';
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

export interface MarkdownPreviewPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function MarkdownPreviewPage({ category, tool }: MarkdownPreviewPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <MarkdownPreviewBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  html: string | null;
  byteSize: number | null;
  charCount: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  html: null,
  byteSize: null,
  charCount: null,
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

function MarkdownPreviewBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [markdown, setMarkdown] = useState('');
  const [allowImages, setAllowImages] = useState(true);
  const [allowLinks, setAllowLinks] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeRunner.run({
      toolId: 'code.markdown_preview',
      toolSlug: toolFullSlug,
      inputs: { markdown, allow_images: allowImages, allow_links: allowLinks },
    });
    if (result.ok) {
      setState({
        status: 'success',
        html: readString(result.outputs, 'html'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        charCount: readNumber(result.outputs, 'char_count'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        html: null,
        byteSize: null,
        charCount: null,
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
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.html !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="md-preview-md">{t('markdown_preview.markdown_label')}</Label>
            <Textarea
              id="md-preview-md"
              data-testid="md-preview-md"
              rows={10}
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              placeholder={t('markdown_preview.markdown_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {t('markdown_preview.markdown_help')}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <Checkbox
                id="md-preview-allow-images"
                data-testid="md-preview-allow-images"
                checked={allowImages}
                onCheckedChange={(v) => setAllowImages(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="md-preview-allow-images" className="cursor-pointer">
                  {t('markdown_preview.allow_images_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('markdown_preview.allow_images_help')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Checkbox
                id="md-preview-allow-links"
                data-testid="md-preview-allow-links"
                checked={allowLinks}
                onCheckedChange={(v) => setAllowLinks(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="md-preview-allow-links" className="cursor-pointer">
                  {t('markdown_preview.allow_links_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('markdown_preview.allow_links_help')}
                </p>
              </div>
            </div>
          </div>
          <div>
            <Button
              data-testid="md-preview-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('markdown_preview.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="md-preview-error">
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
          <CardTitle className="text-lg">
            {t('markdown_preview.rendered_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {showOutput && state.html !== null ? (
            <>
              <div
                data-testid="md-preview-rendered"
                className="prose prose-sm max-w-none rounded-md border bg-card p-4 dark:prose-invert"
                aria-label={t('markdown_preview.rendered_aria')}
                // dompurify-sanitized in the runner — safe to inject.
                dangerouslySetInnerHTML={{ __html: state.html }}
              />
              <details className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <summary className="cursor-pointer font-medium">
                  {t('markdown_preview.view_html_label')}
                </summary>
                <pre
                  data-testid="md-preview-html-source"
                  className="mt-2 max-h-[24rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 text-xs font-mono"
                >
                  <code>{state.html}</code>
                </pre>
              </details>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button
                  data-testid="md-preview-copy"
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleCopy}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('markdown_preview.copy_html_cta')}
                </Button>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.charCount !== null ? (
                    <span data-testid="md-preview-chars">
                      {t('markdown_preview.chars_chip', { count: state.charCount })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="md-preview-bytes">
                      {t('markdown_preview.bytes_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="md-preview-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="md-preview-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
