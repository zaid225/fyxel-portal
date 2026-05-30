// CSS Minifier page (TOOL-code.css_minify — phase-5-tool-builds-p1).
//
// Thin UI on the LIVE `code-formatter.cssMinify` handler. Near-clone of
// HtmlMinifyPage with two deltas: (1) input field `css` instead of `html`,
// (2) second checkbox is `elide_zero_units` instead of `collapse_attrs`.
//
// Runner contract (`src/lib/runners/code-formatter.ts:cssMinify`):
//   - Required `css: string`. Empty/missing → VALIDATION_FAILED.
//   - `keep_comments: boolean` default false.
//   - `elide_zero_units: boolean` default true (rewrites `0px` → `0`).
//   - Output: `{ code, byte_size, original_byte_size, reduction_pct }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeFormatterRunner } from '@/lib/runners/code-formatter';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CssMinifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CssMinifyPage({ category, tool }: CssMinifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <CssMinifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  byteSize: number | null;
  originalByteSize: number | null;
  reductionPct: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  code: null,
  byteSize: null,
  originalByteSize: null,
  reductionPct: null,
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

function CssMinifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [css, setCss] = useState('');
  const [keepComments, setKeepComments] = useState(false);
  const [elideZeroUnits, setElideZeroUnits] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await codeFormatterRunner.run({
      toolId: 'code.css_minify',
      toolSlug: toolFullSlug,
      inputs: { css, keep_comments: keepComments, elide_zero_units: elideZeroUnits },
    });

    if (result.ok) {
      setState({
        status: 'success',
        code: readString(result.outputs, 'code'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        originalByteSize: readNumber(result.outputs, 'original_byte_size'),
        reductionPct: readNumber(result.outputs, 'reduction_pct'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        code: null,
        byteSize: null,
        originalByteSize: null,
        reductionPct: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.code === null) return;
    try {
      await navigator.clipboard.writeText(state.code);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.code !== null
      ? `data:text/css;charset=utf-8,${encodeURIComponent(state.code)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const showOutput = state.status === 'success' && state.code !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="css-minify-css">{t('css_minify.css_label')}</Label>
            <Textarea
              id="css-minify-css"
              data-testid="css-minify-css"
              rows={10}
              value={css}
              onChange={(e) => setCss(e.target.value)}
              placeholder={t('css_minify.css_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('css_minify.css_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <Checkbox
                id="css-minify-keep-comments"
                data-testid="css-minify-keep-comments"
                checked={keepComments}
                onCheckedChange={(v) => setKeepComments(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="css-minify-keep-comments" className="cursor-pointer">
                  {t('css_minify.keep_comments_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('css_minify.keep_comments_help')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Checkbox
                id="css-minify-elide-zero"
                data-testid="css-minify-elide-zero"
                checked={elideZeroUnits}
                onCheckedChange={(v) => setElideZeroUnits(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="css-minify-elide-zero" className="cursor-pointer">
                  {t('css_minify.elide_zero_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('css_minify.elide_zero_help')}
                </p>
              </div>
            </div>
          </div>
          <div>
            <Button
              data-testid="css-minify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('css_minify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="css-minify-error">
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
          {showOutput && state.code !== null ? (
            <>
              <pre
                data-testid="css-minify-output"
                aria-label={t('css_minify.code_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.code}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="css-minify-copy"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={handleCopy}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a
                      data-testid="css-minify-download"
                      href={downloadHref}
                      download="minified.css"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('css_minify.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.originalByteSize !== null ? (
                    <span data-testid="css-minify-original-chip">
                      {t('css_minify.original_chip', { bytes: state.originalByteSize })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="css-minify-minified-chip">
                      {t('css_minify.minified_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.reductionPct !== null ? (
                    <span data-testid="css-minify-reduction-chip">
                      {t('css_minify.reduction_chip', { percent: state.reductionPct })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="css-minify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="css-minify-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
