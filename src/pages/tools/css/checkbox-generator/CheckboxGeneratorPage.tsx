// Checkbox Generator page (css.checkbox_generator).
//
// Size + color + radius + border color → CSS .custom-checkbox rules.
// Preview: actual <input type="checkbox" className="custom-checkbox"> with
// the CSS injected scoped to a unique wrapper id.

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
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SCOPE_ID = 'cg-preview-scope';

export interface CheckboxGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CheckboxGeneratorPage({ category, tool }: CheckboxGeneratorPageProps) {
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

// Defense in depth — refuse to inject CSS that contains a stray tag
// closer or script: scheme. Blocks </style> escape attempts.
function isSafeCssForInjection(css: string): boolean {
  const lower = css.toLowerCase();
  return !lower.includes('</style') && !lower.includes('<script') && !lower.includes('javascript:');
}

function scopeCss(css: string): string {
  return css.replace(/(^|\})\s*([^@{}]+)\s*\{/g, (_m, brace: string, sel: string) => {
    const scoped = sel
      .split(',')
      .map((s) => s.trim())
      .map((s) => (s.startsWith('@') ? s : `#${SCOPE_ID} ${s}`))
      .join(', ');
    return `${brace}${brace ? '\n' : ''}${scoped} {`;
  });
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [size, setSize] = useState('22');
  const [color, setColor] = useState('#3b82f6');
  const [radius, setRadius] = useState('4');
  const [borderColor, setBorderColor] = useState('#d1d5db');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.checkbox_generator',
      toolSlug: toolFullSlug,
      inputs: { size: Number(size), color, radius: Number(radius), border_color: borderColor },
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

  const scopedCss = useMemo(() => {
    if (!state.css) return '';
    if (!isSafeCssForInjection(state.css)) return '';
    return scopeCss(state.css);
  }, [state.css]);
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="cg-size">{t('checkbox_generator.size_label')}</Label>
              <Input id="cg-size" data-testid="cg-size" type="number" min={8} max={64} step={1} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cg-radius">{t('checkbox_generator.radius_label')}</Label>
              <Input id="cg-radius" data-testid="cg-radius" type="number" min={0} step={1} value={radius} onChange={(e) => setRadius(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cg-color">{t('checkbox_generator.color_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="cg-color" data-testid="cg-color" type="text" value={color} onChange={(e) => setColor(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: color }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cg-border-color">{t('checkbox_generator.border_color_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="cg-border-color" data-testid="cg-border-color" type="text" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: borderColor }} />
              </div>
            </div>
          </div>
          <div>
            <Button data-testid="cg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('checkbox_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center gap-6 rounded-md bg-muted/20 p-8 border">
                {/* eslint-disable-next-line react/no-danger -- runner output is sanitized + scoped */}
                <style dangerouslySetInnerHTML={{ __html: scopedCss }} />
                <div id={SCOPE_ID} className="flex items-center gap-6">
                  <div className="flex items-center gap-2">
                    <input type="checkbox" className="custom-checkbox" data-testid="cg-preview-unchecked" aria-label="unchecked example" />
                    <span className="text-sm">{t('checkbox_generator.unchecked_label')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" defaultChecked className="custom-checkbox" data-testid="cg-preview-checked" aria-label="checked example" />
                    <span className="text-sm">{t('checkbox_generator.checked_label')}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="cg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="cg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="cg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="cg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
