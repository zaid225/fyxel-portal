// Loader Generator page (css.loader_generator).
//
// Variant select (8 loaders) + size + color + duration → CSS with
// @keyframes animations. Preview injects the scoped CSS and renders the
// loader markup.

import { useMemo, useState } from 'react';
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
import { ColorInput } from '@/components/tools/ColorInput';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SCOPE_ID = 'lg-preview-scope';
const VARIANT_OPTIONS = ['spinner', 'dual_ring', 'dots_bounce', 'pulse', 'bars', 'ripple', 'ellipsis', 'fading_circle'] as const;
type Variant = (typeof VARIANT_OPTIONS)[number];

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

export interface LoaderGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function LoaderGeneratorPage({ category, tool }: LoaderGeneratorPageProps) {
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
  variant: Variant | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', css: null, variant: null, errorCode: null, errorMessage: null, durationMs: null };

// Markup for each loader variant. The runner scopes ALL of its CSS to the
// `.loader` class regardless of variant — every preview root must carry it
// (previously only variant-specific classes were rendered, so the preview
// stayed unstyled/empty for all 8 variants).
function previewMarkup(variant: Variant): React.ReactElement {
  switch (variant) {
    case 'spinner': return <div className="loader spinner" />;
    case 'dual_ring': return <div className="loader dual-ring" />;
    case 'dots_bounce': return <div className="loader dots-bounce"><div /><div /><div /></div>;
    case 'pulse': return <div className="loader pulse" />;
    case 'bars': return <div className="loader bars"><div /><div /><div /><div /></div>;
    case 'ripple': return <div className="loader ripple"><div /><div /></div>;
    case 'ellipsis': return <div className="loader ellipsis"><div /><div /><div /><div /></div>;
    case 'fading_circle': return <div className="loader fading-circle" />;
  }
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [variant, setVariant] = useState<Variant>('spinner');
  const [size, setSize] = useState('40');
  const [color, setColor] = useState('#3b82f6');
  const [duration, setDuration] = useState('1.2');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.loader_generator',
      toolSlug: toolFullSlug,
      inputs: { variant, size: Number(size), color, duration: Number(duration) },
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const v = result.outputs.variant as Variant;
      setState({ status: 'success', css, variant: v, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
              <Label htmlFor="lg-variant">{t('loader_generator.variant_label')}</Label>
              <Select value={variant} onValueChange={(v) => setVariant(v as Variant)}>
                <SelectTrigger id="lg-variant" data-testid="lg-variant"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {VARIANT_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{t(`loader_generator.variant_options.${opt}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lg-size">{t('loader_generator.size_label')}</Label>
              <Input id="lg-size" data-testid="lg-size" type="number" min={8} step={1} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lg-color">{t('loader_generator.color_label')}</Label>
              <ColorInput id="lg-color" data-testid="lg-color" value={color} onChange={setColor} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lg-duration">{t('loader_generator.duration_label')}</Label>
              <Input id="lg-duration" data-testid="lg-duration" type="number" min={0.1} step={0.1} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="lg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="lg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null && state.variant !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('loader_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center rounded-md bg-muted/20 p-12 border">
                {/* eslint-disable-next-line react/no-danger -- scoped sanitized runner CSS */}
                <style dangerouslySetInnerHTML={{ __html: scopedCss }} />
                <div id={SCOPE_ID} data-testid="lg-preview">{previewMarkup(state.variant)}</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="lg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.css}</pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="lg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="lg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="lg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
