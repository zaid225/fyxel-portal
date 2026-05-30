// Glitch Generator page (css.glitch_generator).
//
// Text + 2 colors + duration → CSS animation. Preview: inject the CSS
// scoped to a unique wrapper class and apply the .glitch element.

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

const SCOPE_ID = 'gg-preview-scope';

export interface GlitchGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GlitchGeneratorPage({ category, tool }: GlitchGeneratorPageProps) {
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
  text: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', css: null, text: null, errorCode: null, errorMessage: null, durationMs: null };

// Defense in depth: even though the runner outputs pure CSS built from
// hex-validated colors + a single-quote-escaped text input, refuse to
// inject any string that contains a stray tag closer or script:/javascript:
// scheme. This blocks </style> escape attempts that would let arbitrary
// HTML follow.
function isSafeCssForInjection(css: string): boolean {
  const lower = css.toLowerCase();
  return !lower.includes('</style') && !lower.includes('<script') && !lower.includes('javascript:');
}

// Scope the runner CSS to a unique selector so it can't leak across the
// app. The runner emits `.glitch`, `.glitch::before`, etc. We prefix each
// rule with `#gg-preview-scope `.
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
  const [text, setText] = useState('GLITCH');
  const [colorA, setColorA] = useState('#ff00ff');
  const [colorB, setColorB] = useState('#00ffff');
  const [duration, setDuration] = useState('1.5');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.glitch_generator',
      toolSlug: toolFullSlug,
      inputs: { text, color_a: colorA, color_b: colorB, duration: Number(duration) },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const txt = typeof result.outputs.text === 'string' ? result.outputs.text : null;
      setState({ status: 'success', css, text: txt, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
          <div className="space-y-2">
            <Label htmlFor="gg-text">{t('glitch_generator.text_label')}</Label>
            <Input id="gg-text" data-testid="gg-text" type="text" value={text} onChange={(e) => setText(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="gg-color-a">{t('glitch_generator.color_a_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="gg-color-a" data-testid="gg-color-a" type="text" value={colorA} onChange={(e) => setColorA(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: colorA }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="gg-color-b">{t('glitch_generator.color_b_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="gg-color-b" data-testid="gg-color-b" type="text" value={colorB} onChange={(e) => setColorB(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: colorB }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="gg-duration">{t('glitch_generator.duration_label')}</Label>
              <Input id="gg-duration" data-testid="gg-duration" type="number" min={0.1} max={10} step={0.1} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="gg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="gg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null && state.text !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('glitch_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-slate-900 p-12">
                {/* eslint-disable-next-line react/no-danger -- runner output is sanitized + scoped */}
                <style dangerouslySetInnerHTML={{ __html: scopedCss }} />
                <div id={SCOPE_ID}>
                  <span className="glitch" data-text={state.text} style={{ fontSize: '3rem' }} data-testid="gg-preview">
                    {state.text}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="gg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="gg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="gg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="gg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
