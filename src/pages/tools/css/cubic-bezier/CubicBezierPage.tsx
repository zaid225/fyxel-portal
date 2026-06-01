// Cubic Bezier page (css.cubic_bezier).
//
// Preset select (11) or 4 numeric controls → transition-timing-function
// CSS. Preview: SVG curve drawn from runner-returned samples + an
// animated dot demonstrating the easing on hover/click.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Radix Select disallows empty-string `value`. Use a sentinel that's
// translated to an empty preset (= manual control points) at dispatch
// time.
const CUSTOM = '__custom__';
const PRESET_OPTIONS = [
  CUSTOM, 'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out',
  'ease-in-quad', 'ease-out-quad', 'ease-in-out-quad',
  'ease-in-cubic', 'ease-out-cubic', 'ease-in-out-cubic',
] as const;
type Preset = (typeof PRESET_OPTIONS)[number];

export interface CubicBezierPageProps { category: PublicCategory; tool: PublicTool; }
export default function CubicBezierPage({ category, tool }: CubicBezierPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  css: string | null;
  value: string | null;
  samples: [number, number][] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', css: null, value: null, samples: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [preset, setPreset] = useState<Preset>('ease-in-out');
  const [p1x, setP1x] = useState('0.42');
  const [p1y, setP1y] = useState('0');
  const [p2x, setP2x] = useState('0.58');
  const [p2y, setP2y] = useState('1');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = {};
    if (preset && preset !== CUSTOM) inputs.preset = preset;
    else {
      inputs.p1x = Number(p1x); inputs.p1y = Number(p1y);
      inputs.p2x = Number(p2x); inputs.p2y = Number(p2y);
    }
    const result = await cssRunner.run({
      toolId: 'css.cubic_bezier',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const value = typeof result.outputs.value === 'string' ? result.outputs.value : null;
      const samples = Array.isArray(result.outputs.samples) ? (result.outputs.samples as [number, number][]) : null;
      setState({ status: 'success', css, value, samples, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.css === null) return;
    try { await navigator.clipboard.writeText(state.css); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  // Build the curve path from samples. SVG coords: x→right, y→down. CSS
  // bezier y∈[0,1] where 1=end → invert for natural drawing.
  const curvePath = state.samples
    ? state.samples
        .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x * 200} ${(1 - y) * 200}`)
        .join(' ')
    : '';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="cb-preset">{t('cubic_bezier.preset_label')}</Label>
            <Select value={preset} onValueChange={(v) => setPreset(v as Preset)}>
              <SelectTrigger id="cb-preset" data-testid="cb-preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                {PRESET_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {opt === CUSTOM ? t('cubic_bezier.preset_custom') : opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('cubic_bezier.preset_help')}</p>
          </div>
          {preset === CUSTOM ? (
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="cb-p1x">P1.x</Label>
                <Input id="cb-p1x" data-testid="cb-p1x" type="number" min={0} max={1} step={0.01} value={p1x} onChange={(e) => setP1x(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cb-p1y">P1.y</Label>
                <Input id="cb-p1y" data-testid="cb-p1y" type="number" step={0.01} value={p1y} onChange={(e) => setP1y(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cb-p2x">P2.x</Label>
                <Input id="cb-p2x" data-testid="cb-p2x" type="number" min={0} max={1} step={0.01} value={p2x} onChange={(e) => setP2x(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="cb-p2y">P2.y</Label>
                <Input id="cb-p2y" data-testid="cb-p2y" type="number" step={0.01} value={p2y} onChange={(e) => setP2y(e.target.value)} />
              </div>
            </div>
          ) : null}
          <div>
            <Button data-testid="cb-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cb-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('cubic_bezier.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-8 border">
                <svg data-testid="cb-preview" width="220" height="220" viewBox="-10 -10 220 220" className="overflow-visible">
                  <rect x="0" y="0" width="200" height="200" fill="none" stroke="#cbd5e1" strokeDasharray="4 4" />
                  <line x1="0" y1="200" x2="200" y2="0" stroke="#cbd5e1" strokeDasharray="2 4" />
                  <path d={curvePath} fill="none" stroke="#3b82f6" strokeWidth="3" />
                  <text x="0" y="215" fontSize="10" fill="#64748b">0</text>
                  <text x="195" y="215" fontSize="10" fill="#64748b">1</text>
                  <text x="-10" y="205" fontSize="10" fill="#64748b">0</text>
                  <text x="-10" y="10" fontSize="10" fill="#64748b">1</text>
                </svg>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="cb-css" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="cb-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="cb-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="cb-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
