// SVG Pattern Generator page (svg.svg_pattern_generator).
//
// Kind select (5 patterns) + tile_size + colors + canvas dims → tiled SVG.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KINDS = ['dots', 'grid', 'diagonals', 'waves', 'triangles'] as const;
type Kind = (typeof KINDS)[number];

export interface SvgPatternGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgPatternGeneratorPage({ category, tool }: SvgPatternGeneratorPageProps) {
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
  byteSize: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', code: null, byteSize: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [kind, setKind] = useState<Kind>('dots');
  const [tileSize, setTileSize] = useState('32');
  const [foreground, setForeground] = useState('#1F2937');
  const [background, setBackground] = useState('#F3F4F6');
  const [canvasWidth, setCanvasWidth] = useState('400');
  const [canvasHeight, setCanvasHeight] = useState('400');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_pattern_generator',
      toolSlug: toolFullSlug,
      inputs: {
        kind, tile_size: Number(tileSize), foreground, background,
        canvas_width: Number(canvasWidth), canvas_height: Number(canvasHeight),
      },
    });
    if (result.ok) {
      const code = typeof result.outputs.code === 'string' ? result.outputs.code : null;
      const byteSize = typeof result.outputs.byte_size === 'number' ? result.outputs.byte_size : null;
      setState({ status: 'success', code, byteSize, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="spg-kind">{t('svg_pattern_generator.kind_label')}</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
                <SelectTrigger id="spg-kind" data-testid="spg-kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {KINDS.map((k) => <SelectItem key={k} value={k}>{t(`svg_pattern_generator.kind_options.${k}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="spg-tile">{t('svg_pattern_generator.tile_label')}</Label>
              <Input id="spg-tile" data-testid="spg-tile" type="number" min={4} max={256} step={1} value={tileSize} onChange={(e) => setTileSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="spg-fg">{t('svg_pattern_generator.foreground_label')}</Label>
              <ColorInput id="spg-fg" data-testid="spg-fg" value={foreground} onChange={setForeground} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="spg-bg">{t('svg_pattern_generator.background_label')}</Label>
              <ColorInput id="spg-bg" data-testid="spg-bg" value={background} onChange={setBackground} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="spg-w">{t('svg_pattern_generator.width_label')}</Label>
              <Input id="spg-w" data-testid="spg-w" type="number" min={16} step={1} value={canvasWidth} onChange={(e) => setCanvasWidth(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="spg-h">{t('svg_pattern_generator.height_label')}</Label>
              <Input id="spg-h" data-testid="spg-h" type="number" min={16} step={1} value={canvasHeight} onChange={(e) => setCanvasHeight(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="spg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="spg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.code !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('svg_pattern_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-4 border overflow-auto">
                {/* eslint-disable-next-line react/no-danger -- runner output uses escaped colors and computed numbers */}
                <div data-testid="spg-preview" dangerouslySetInnerHTML={{ __html: state.code }} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="spg-code" className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopy} data-testid="spg-copy" className="gap-2">
                    <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a data-testid="spg-download" href={downloadHref} download="pattern.svg">
                      <Download className="h-4 w-4" aria-hidden="true" />{t('svg_pattern_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? <span data-testid="spg-bytes">{t('svg_pattern_generator.bytes_chip', { bytes: state.byteSize })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="spg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="spg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
