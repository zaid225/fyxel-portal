// SVG Blob Generator page (svg.svg_blob_generator).
//
// Random organic blob via deterministic seeded RNG. Inputs: points (3-32),
// randomness (0..1), size (px), seed (string), fill_color, stroke_color.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import { svgClientRunner } from '@/lib/runners/svg-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SvgBlobGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SvgBlobGeneratorPage({ category, tool }: SvgBlobGeneratorPageProps) {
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
  const [points, setPoints] = useState('8');
  const [randomness, setRandomness] = useState('0.3');
  const [size, setSize] = useState('200');
  const [seed, setSeed] = useState('blob-1');
  const [fillColor, setFillColor] = useState('#7C3AED');
  const [strokeColor, setStrokeColor] = useState('none');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun(overrideSeed?: string) {
    setState({ ...INITIAL, status: 'running' });
    const effectiveSeed = overrideSeed ?? seed;
    if (overrideSeed !== undefined) setSeed(overrideSeed);
    const result = await svgClientRunner.run({
      toolId: 'svg.svg_blob_generator',
      toolSlug: toolFullSlug,
      inputs: {
        points: Number(points),
        randomness: Number(randomness),
        size: Number(size),
        seed: effectiveSeed,
        fill_color: fillColor,
        stroke_color: strokeColor,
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
  function regenerate() {
    void handleRun(`blob-${Math.floor(Math.random() * 1_000_000).toString(36)}`);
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
              <Label htmlFor="sbg-points">{t('svg_blob_generator.points_label')}</Label>
              <Input id="sbg-points" data-testid="sbg-points" type="number" min={3} max={32} step={1} value={points} onChange={(e) => setPoints(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sbg-randomness">{t('svg_blob_generator.randomness_label')}</Label>
              <Input id="sbg-randomness" data-testid="sbg-randomness" type="number" min={0} max={1} step={0.05} value={randomness} onChange={(e) => setRandomness(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sbg-size">{t('svg_blob_generator.size_label')}</Label>
              <Input id="sbg-size" data-testid="sbg-size" type="number" min={16} step={1} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sbg-seed">{t('svg_blob_generator.seed_label')}</Label>
              <Input id="sbg-seed" data-testid="sbg-seed" type="text" value={seed} onChange={(e) => setSeed(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sbg-fill">{t('svg_blob_generator.fill_label')}</Label>
              <ColorInput id="sbg-fill" data-testid="sbg-fill" value={fillColor} onChange={setFillColor} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sbg-stroke">{t('svg_blob_generator.stroke_label')}</Label>
              <ColorInput id="sbg-stroke" data-testid="sbg-stroke" value={strokeColor} onChange={setStrokeColor} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button data-testid="sbg-run" size="lg" onClick={() => handleRun()} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
            <Button data-testid="sbg-regenerate" variant="outline" size="lg" onClick={regenerate} disabled={isRunning} className="gap-2">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />{t('svg_blob_generator.regenerate_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sbg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.code !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('svg_blob_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-8 border">
                {/* eslint-disable-next-line react/no-danger -- runner output is shape-only SVG built from validated inputs */}
                <div data-testid="sbg-preview" dangerouslySetInnerHTML={{ __html: state.code }} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="sbg-code" className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.code}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sbg-copy" className="gap-2">
                    <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a data-testid="sbg-download" href={downloadHref} download="blob.svg">
                      <Download className="h-4 w-4" aria-hidden="true" />{t('svg_blob_generator.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.byteSize !== null ? <span data-testid="sbg-bytes">{t('svg_blob_generator.bytes_chip', { bytes: state.byteSize })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="sbg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="sbg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
