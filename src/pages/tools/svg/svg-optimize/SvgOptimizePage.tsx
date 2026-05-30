// SVG Optimizer page (TOOL-svg.svg_optimize — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// SECOND consumer of the `svg-client-runner` family. This page pays off
// the runner-chunk extraction that the first svg-* ship (svg_to_png)
// inlined: Rollup hoists `svg-client-runner` into its own shared chunk
// the moment a second importer lands, and SvgToPngPage drops from its
// runner-inlined cost down to UI-only weight. Same amortisation story
// proven by code-formatter → js_beautify, color-converter-runner →
// contrast_checker, and css-runner → box_shadow_generator.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`svg`) for the SVG source.
//   - Three boolean Checkboxes mapping 1:1 to the runner inputs:
//       keep_comments / keep_editor_data / keep_namespaces. Each defaults
//       to false (the runner's default behavior: strip everything for max
//       reduction).
//   - Run button → dispatches to `svgClientRunner`.
//   - Output card: optimized SVG body in a <pre><code> block with Copy +
//     Download anchor + chips for original bytes / minified bytes /
//     reduction percentage / duration.
//   - Inline `<Alert>` for VALIDATION_FAILED / HANDLER_THREW.
//
// Runner contract pins (`src/lib/runners/svg-client-runner.ts:svgOptimize`)
// ─────────────────────────────────────────────────────────────────────────
//   1. Required input `svg: string` containing an `<svg` root element.
//      Missing / empty / non-SVG → VALIDATION_FAILED.
//   2. `keep_comments` (boolean, default false). When false, all
//      `<!-- … -->` blocks are dropped.
//   3. `keep_editor_data` (boolean, default false). When false, drops
//      `sodipodi:*` / `inkscape:*` attributes + `<metadata>…</metadata>`
//      blocks entirely.
//   4. `keep_namespaces` (boolean, default false). Only honoured when
//      `keep_editor_data === false`: keeps the `xmlns:sodipodi` /
//      `xmlns:inkscape` declarations on the root even after the matching
//      attrs are gone.
//   5. Output shape: { code, byte_size, original_byte_size,
//      reduction_pct }. The page reads all four.
//
// `plan_gate='free'` default → no `<PermissionGuard>` wrap.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Copy, Download, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SvgOptimizePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function SvgOptimizePage({ category, tool }: SvgOptimizePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <SvgOptimizeBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function SvgOptimizeBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState('');
  const [keepComments, setKeepComments] = useState(false);
  const [keepEditorData, setKeepEditorData] = useState(false);
  const [keepNamespaces, setKeepNamespaces] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });

    const result = await svgClientRunner.run({
      toolId: 'svg.svg_optimize',
      toolSlug: toolFullSlug,
      inputs: {
        svg,
        keep_comments: keepComments,
        keep_editor_data: keepEditorData,
        keep_namespaces: keepNamespaces,
      },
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
    if (!state.code) return;
    try {
      await navigator.clipboard.writeText(state.code);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.code !== null
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.code)}`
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
            <Label htmlFor="svg-optimize-input">{t('svg_optimize.svg_label')}</Label>
            <Textarea
              id="svg-optimize-input"
              data-testid="svg-optimize-input"
              rows={10}
              value={svg}
              onChange={(e) => setSvg(e.target.value)}
              placeholder={t('svg_optimize.svg_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('svg_optimize.svg_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="svg-optimize-keep-comments"
                  data-testid="svg-optimize-keep-comments"
                  checked={keepComments}
                  onCheckedChange={(v) => setKeepComments(v === true)}
                />
                <Label htmlFor="svg-optimize-keep-comments" className="cursor-pointer">
                  {t('svg_optimize.keep_comments_label')}
                </Label>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('svg_optimize.keep_comments_help')}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="svg-optimize-keep-editor-data"
                  data-testid="svg-optimize-keep-editor-data"
                  checked={keepEditorData}
                  onCheckedChange={(v) => setKeepEditorData(v === true)}
                />
                <Label htmlFor="svg-optimize-keep-editor-data" className="cursor-pointer">
                  {t('svg_optimize.keep_editor_data_label')}
                </Label>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('svg_optimize.keep_editor_data_help')}
              </p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="svg-optimize-keep-namespaces"
                  data-testid="svg-optimize-keep-namespaces"
                  checked={keepNamespaces}
                  onCheckedChange={(v) => setKeepNamespaces(v === true)}
                />
                <Label htmlFor="svg-optimize-keep-namespaces" className="cursor-pointer">
                  {t('svg_optimize.keep_namespaces_label')}
                </Label>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('svg_optimize.keep_namespaces_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="svg-optimize-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('svg_optimize.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="svg-optimize-error">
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
            <div className="space-y-3">
              <pre
                data-testid="svg-optimize-output"
                aria-label={t('svg_optimize.code_aria')}
                className="max-h-[24rem] overflow-auto rounded-md border bg-muted/40 p-3 text-xs"
              >
                <code className="font-mono">{state.code}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="svg-optimize-copy"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={handleCopy}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('svg_optimize.copy_cta')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a
                      data-testid="svg-optimize-download"
                      href={downloadHref}
                      download="svg-optimized.svg"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('svg_optimize.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.originalByteSize !== null ? (
                    <span data-testid="svg-optimize-original-chip">
                      {t('svg_optimize.original_chip', { bytes: state.originalByteSize })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="svg-optimize-minified-chip">
                      {t('svg_optimize.minified_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.reductionPct !== null ? (
                    <span data-testid="svg-optimize-reduction-chip">
                      {t('svg_optimize.reduction_chip', { percent: state.reductionPct })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="svg-optimize-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="svg-optimize-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
