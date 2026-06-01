// SVG Path Simplify page (svg.svg_path_simplify).
//
// SVG textarea + tolerance → simplified SVG. Stats: paths_processed,
// original_points, simplified_points, byte_size.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SvgPathSimplifyPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgPathSimplifyPage({ category, tool }: SvgPathSimplifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  pathsProcessed: number | null;
  originalPoints: number | null;
  simplifiedPoints: number | null;
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', code: null, pathsProcessed: null, originalPoints: null,
  simplifiedPoints: null, byteSize: null, errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [svg, setSvg] = useState('');
  const [tolerance, setTolerance] = useState('1.0');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_path_simplify',
      toolSlug: toolFullSlug,
      inputs: { svg, tolerance: Number(tolerance) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        code: typeof o.code === 'string' ? o.code : null,
        pathsProcessed: typeof o.paths_processed === 'number' ? o.paths_processed : null,
        originalPoints: typeof o.original_points === 'number' ? o.original_points : null,
        simplifiedPoints: typeof o.simplified_points === 'number' ? o.simplified_points : null,
        byteSize: typeof o.byte_size === 'number' ? o.byte_size : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.code) return;
    try { await navigator.clipboard.writeText(state.code); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const downloadHref = state.code ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(state.code)}` : '#';
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sps-svg">{t('svg_path_simplify.svg_label')}</Label>
            <Textarea id="sps-svg" data-testid="sps-svg" rows={10} value={svg}
              onChange={(e) => setSvg(e.target.value)} placeholder={t('svg_path_simplify.svg_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sps-tolerance">{t('svg_path_simplify.tolerance_label')}</Label>
              <Input id="sps-tolerance" data-testid="sps-tolerance" type="number" min={0} step={0.1} value={tolerance}
                onChange={(e) => setTolerance(e.target.value)} />
              <p className="text-xs text-muted-foreground">{t('svg_path_simplify.tolerance_help')}</p>
            </div>
          </div>
          <div>
            <Button data-testid="sps-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sps-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.code !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="sps-code" className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sps-copy" className="gap-2">
                    <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a data-testid="sps-download" href={downloadHref} download="simplified.svg">
                      <Download className="h-4 w-4" aria-hidden="true" />{t('svg_path_simplify.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.pathsProcessed !== null ? <span data-testid="sps-paths">{t('svg_path_simplify.paths_chip', { n: state.pathsProcessed })}</span> : null}
                  {state.originalPoints !== null && state.simplifiedPoints !== null ? (
                    <span data-testid="sps-points">{t('svg_path_simplify.points_chip', { before: state.originalPoints, after: state.simplifiedPoints })}</span>
                  ) : null}
                  {state.byteSize !== null ? <span data-testid="sps-bytes">{t('svg_path_simplify.bytes_chip', { bytes: state.byteSize })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="sps-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="sps-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
