// Switch Generator page (css.switch_generator).
//
// Width + height + 2 colors → .custom-switch CSS. Preview: real checkbox
// inputs with the scoped CSS applied.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SCOPE_ID = 'sg-preview-scope';

function isSafeCssForInjection(css: string): boolean {
  const lower = css.toLowerCase();
  return !lower.includes('</style') && !lower.includes('<script') && !lower.includes('javascript:');
}
function scopeCss(css: string): string {
  return css.replace(/(^|\})\s*([^@{}]+)\s*\{/g, (_m, brace: string, sel: string) => {
    const scoped = sel.split(',').map((s) => s.trim()).map((s) => (s.startsWith('@') ? s : `#${SCOPE_ID} ${s}`)).join(', ');
    return `${brace}${brace ? '\n' : ''}${scoped} {`;
  });
}

export interface SwitchGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SwitchGeneratorPage({ category, tool }: SwitchGeneratorPageProps) {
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
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', css: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [width, setWidth] = useState('44');
  const [height, setHeight] = useState('24');
  const [colorOn, setColorOn] = useState('#3b82f6');
  const [colorOff, setColorOff] = useState('#d1d5db');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.switch_generator',
      toolSlug: toolFullSlug,
      inputs: { width: Number(width), height: Number(height), color_on: colorOn, color_off: colorOff },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      setState({ status: 'success', css, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.css === null) return;
    try { await navigator.clipboard.writeText(state.css); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const scopedCss = useMemo(() => state.css && isSafeCssForInjection(state.css) ? scopeCss(state.css) : '', [state.css]);
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sg-width">{t('switch_generator.width_label')}</Label>
              <Input id="sg-width" data-testid="sg-width" type="number" min={16} step={1} value={width} onChange={(e) => setWidth(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sg-height">{t('switch_generator.height_label')}</Label>
              <Input id="sg-height" data-testid="sg-height" type="number" min={8} step={1} value={height} onChange={(e) => setHeight(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sg-color-on">{t('switch_generator.color_on_label')}</Label>
              <ColorInput id="sg-color-on" data-testid="sg-color-on" value={colorOn} onChange={setColorOn} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sg-color-off">{t('switch_generator.color_off_label')}</Label>
              <ColorInput id="sg-color-off" data-testid="sg-color-off" value={colorOff} onChange={setColorOff} />
            </div>
          </div>
          <div>
            <Button data-testid="sg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('switch_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center gap-6 rounded-md bg-muted/20 p-8 border">
                {/* eslint-disable-next-line react/no-danger -- scoped sanitized runner CSS */}
                <style dangerouslySetInnerHTML={{ __html: scopedCss }} />
                <div id={SCOPE_ID} className="flex items-center gap-6">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" className="custom-switch" data-testid="sg-preview-off" aria-label="off" />
                    <span className="text-sm">{t('switch_generator.off_label')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked className="custom-switch" data-testid="sg-preview-on" aria-label="on" />
                    <span className="text-sm">{t('switch_generator.on_label')}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="sg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="sg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="sg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
