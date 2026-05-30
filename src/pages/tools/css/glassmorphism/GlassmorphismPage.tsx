// Glassmorphism page (css.glassmorphism).
//
// Blur + opacity + tint + radius + border/shadow toggles. Runner returns
// { css, background, backdrop_filter, line_count }. Preview: glass card
// floating over a patterned background.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface GlassmorphismPageProps { category: PublicCategory; tool: PublicTool; }
export default function GlassmorphismPage({ category, tool }: GlassmorphismPageProps) {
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
  background: string | null;
  backdropFilter: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', css: null, background: null, backdropFilter: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [blur, setBlur] = useState('10');
  const [opacity, setOpacity] = useState('0.2');
  const [tint, setTint] = useState('#ffffff');
  const [radius, setRadius] = useState('16');
  const [border, setBorder] = useState(true);
  const [shadow, setShadow] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.glassmorphism',
      toolSlug: toolFullSlug,
      inputs: {
        blur: Number(blur),
        opacity: Number(opacity),
        tint,
        radius: Number(radius),
        border,
        shadow,
      },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const bg = typeof result.outputs.background === 'string' ? result.outputs.background : null;
      const bf = typeof result.outputs.backdrop_filter === 'string' ? result.outputs.backdrop_filter : null;
      setState({ status: 'success', css, background: bg, backdropFilter: bf, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="gm-blur">{t('glassmorphism.blur_label')}</Label>
              <Input id="gm-blur" data-testid="gm-blur" type="number" min={0} max={50} step={1} value={blur} onChange={(e) => setBlur(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gm-opacity">{t('glassmorphism.opacity_label')}</Label>
              <Input id="gm-opacity" data-testid="gm-opacity" type="number" min={0} max={1} step={0.05} value={opacity} onChange={(e) => setOpacity(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="gm-tint">{t('glassmorphism.tint_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="gm-tint" data-testid="gm-tint" type="text" value={tint} onChange={(e) => setTint(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: tint }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="gm-radius">{t('glassmorphism.radius_label')}</Label>
              <Input id="gm-radius" data-testid="gm-radius" type="number" min={0} step={1} value={radius} onChange={(e) => setRadius(e.target.value)} />
            </div>
          </div>
          <div className="flex gap-6">
            <div className="flex items-center gap-2">
              <Checkbox id="gm-border" data-testid="gm-border" checked={border} onCheckedChange={(v) => setBorder(v === true)} />
              <Label htmlFor="gm-border">{t('glassmorphism.border_label')}</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="gm-shadow" data-testid="gm-shadow" checked={shadow} onCheckedChange={(v) => setShadow(v === true)} />
              <Label htmlFor="gm-shadow">{t('glassmorphism.shadow_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="gm-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="gm-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('glassmorphism.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div
                className="relative flex items-center justify-center rounded-md p-12 overflow-hidden"
                style={{ minHeight: 280, background: 'linear-gradient(135deg, #ff6b9d 0%, #c1a8ff 50%, #6dd5ed 100%)' }}
              >
                <div
                  data-testid="gm-preview"
                  className="text-center font-semibold text-white"
                  style={{
                    background: state.background ?? 'rgba(255,255,255,0.2)',
                    backdropFilter: state.backdropFilter ?? 'blur(10px)',
                    WebkitBackdropFilter: state.backdropFilter ?? 'blur(10px)',
                    border: border ? '1px solid rgba(255, 255, 255, 0.18)' : undefined,
                    boxShadow: shadow ? '0 8px 32px rgba(31, 38, 135, 0.37)' : undefined,
                    borderRadius: `${Number(radius)}px`,
                    padding: '24px 32px',
                  }}
                >
                  Glass morphism preview
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="gm-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="gm-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="gm-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="gm-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
