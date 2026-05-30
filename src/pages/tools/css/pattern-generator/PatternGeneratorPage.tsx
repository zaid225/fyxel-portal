// Pattern Generator page (css.pattern_generator).
//
// Pattern type select + 2 colors + size → CSS background-image. Preview:
// box with the generated background-image applied.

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

const PATTERN_OPTIONS = ['stripes', 'checkered', 'dots', 'grid', 'diagonal'] as const;
type Pattern = (typeof PATTERN_OPTIONS)[number];

export interface PatternGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function PatternGeneratorPage({ category, tool }: PatternGeneratorPageProps) {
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

// Parse the runner's css output to extract background-image + background-size
// for inline-style preview rendering.
function extractCssDecls(css: string): { backgroundImage?: string; backgroundSize?: string } {
  const imgMatch = css.match(/background-image:\s*([^;]+);/);
  const sizeMatch = css.match(/background-size:\s*([^;]+);/);
  const out: { backgroundImage?: string; backgroundSize?: string } = {};
  if (imgMatch?.[1]) out.backgroundImage = imgMatch[1].trim();
  if (sizeMatch?.[1]) out.backgroundSize = sizeMatch[1].trim();
  return out;
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [pattern, setPattern] = useState<Pattern>('stripes');
  const [colorA, setColorA] = useState('#f3f4f6');
  const [colorB, setColorB] = useState('#9ca3af');
  const [size, setSize] = useState('20');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await cssRunner.run({
      toolId: 'css.pattern_generator',
      toolSlug: toolFullSlug,
      inputs: { pattern, color_a: colorA, color_b: colorB, size: Number(size) },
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

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const previewStyle = state.css ? extractCssDecls(state.css) : {};

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pg-pattern">{t('pattern_generator.pattern_label')}</Label>
              <Select value={pattern} onValueChange={(v) => setPattern(v as Pattern)}>
                <SelectTrigger id="pg-pattern" data-testid="pg-pattern"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PATTERN_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{t(`pattern_generator.pattern_options.${opt}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pg-size">{t('pattern_generator.size_label')}</Label>
              <Input id="pg-size" data-testid="pg-size" type="number" min={2} step={1} value={size} onChange={(e) => setSize(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pg-color-a">{t('pattern_generator.color_a_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="pg-color-a" data-testid="pg-color-a" type="text" value={colorA} onChange={(e) => setColorA(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: colorA }} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pg-color-b">{t('pattern_generator.color_b_label')}</Label>
              <div className="flex items-center gap-2">
                <Input id="pg-color-b" data-testid="pg-color-b" type="text" value={colorB} onChange={(e) => setColorB(e.target.value)} className="font-mono" />
                <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: colorB }} />
              </div>
            </div>
          </div>
          <div>
            <Button data-testid="pg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="pg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.css !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('pattern_generator.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div
                data-testid="pg-preview"
                className="h-64 w-full rounded-md border"
                style={previewStyle}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="pg-css" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="pg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="pg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="pg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
