// Triangle Generator page (css.triangle_generator).
//
// Direction select + size + color → CSS string. Preview: actual triangle
// element styled with the generated CSS values.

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

const DIRECTION_OPTIONS = ['up', 'down', 'left', 'right'] as const;
type Direction = (typeof DIRECTION_OPTIONS)[number];

export interface TriangleGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TriangleGeneratorPage({ category, tool }: TriangleGeneratorPageProps) {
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
  size: number | null;
  color: string | null;
  direction: Direction | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', css: null, size: null, color: null, direction: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function previewBorders(direction: Direction, size: number, color: string): React.CSSProperties {
  const t = 'transparent';
  switch (direction) {
    case 'up':    return { borderLeft: `${size}px solid ${t}`, borderRight: `${size}px solid ${t}`, borderBottom: `${size}px solid ${color}` };
    case 'down':  return { borderLeft: `${size}px solid ${t}`, borderRight: `${size}px solid ${t}`, borderTop: `${size}px solid ${color}` };
    case 'left':  return { borderTop: `${size}px solid ${t}`, borderBottom: `${size}px solid ${t}`, borderRight: `${size}px solid ${color}` };
    case 'right': return { borderTop: `${size}px solid ${t}`, borderBottom: `${size}px solid ${t}`, borderLeft: `${size}px solid ${color}` };
  }
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [direction, setDirection] = useState<Direction>('up');
  const [size, setSize] = useState('40');
  const [color, setColor] = useState('#3b82f6');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.triangle_generator',
      toolSlug: toolFullSlug,
      inputs: { direction, size: Number(size), color },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const sz = typeof result.outputs.size === 'number' ? result.outputs.size : null;
      const c = typeof result.outputs.color === 'string' ? result.outputs.color : null;
      const d = result.outputs.direction as Direction;
      setState({ status: 'success', css, size: sz, color: c, direction: d, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="tg-direction">{t('triangle_generator.direction_label')}</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as Direction)}>
                <SelectTrigger id="tg-direction" data-testid="tg-direction"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DIRECTION_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{t(`triangle_generator.direction_options.${opt}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tg-size">{t('triangle_generator.size_label')}</Label>
              <Input id="tg-size" data-testid="tg-size" type="number" min={1} step={1} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tg-color">{t('triangle_generator.color_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="tg-color" data-testid="tg-color" type="text" value={color} onChange={(e) => setColor(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: color }} />
              </div>
            </div>
          </div>
          <div>
            <Button data-testid="tg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null && state.direction !== null && state.size !== null && state.color !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('triangle_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center bg-muted/20 p-8 rounded-md border">
                <div data-testid="tg-preview" style={{ width: 0, height: 0, ...previewBorders(state.direction, state.size, state.color) }} />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="tg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="tg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="tg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
