// Color Picker page (color.color_picker).
//
// Same describeColor() output as color_converter, but with `color` optional
// (defaults to '#3b82f6'). Renders the full color description: hex,
// hex_with_alpha, rgb, hsl, hsv, cmyk, complement, named (if matched).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { colorConverterRunner } from '@/lib/runners/color-converter-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMAT_KEYS = ['hex', 'rgb', 'hsl'] as const;
type FormatKey = (typeof FORMAT_KEYS)[number];

export interface ColorPickerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ColorPickerPage({ category, tool }: ColorPickerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
type Formats = Readonly<Partial<Record<FormatKey, string>>>;
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  formats: Formats | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', formats: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [color, setColor] = useState('#3b82f6');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await colorConverterRunner.run({
      toolId: 'color.color_picker',
      toolSlug: toolFullSlug,
      inputs: { color },
    });
    if (result.ok) {
      const out: Partial<Record<FormatKey, string>> = {};
      for (const k of FORMAT_KEYS) {
        const v = result.outputs[k];
        if (typeof v === 'string') out[k] = v;
      }
      setState({ status: 'success', formats: out, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function copyFormat(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="color-picker-color">{t('color_picker.color_label')}</Label>
            <div className="flex items-center gap-3">
              <Input id="color-picker-color" data-testid="color-picker-color" type="text"
                value={color} onChange={(e) => setColor(e.target.value)}
                placeholder="#3b82f6" className="font-mono" />
              <div className="h-9 w-9 rounded-md border" style={{ backgroundColor: color }} />
            </div>
            <p className="text-xs text-muted-foreground">{t('color_picker.help')}</p>
          </div>
          <div>
            <Button data-testid="color-picker-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="color-picker-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.formats !== null ? (
            <>
              <div className="flex items-center gap-4">
                <div data-testid="color-picker-swatch" className="h-24 w-24 rounded-md border shadow-sm"
                  style={{ backgroundColor: state.formats.hex ?? color }} aria-label="picked color" />
                {state.formats.hex ? (
                  <div className="font-mono text-2xl uppercase" data-testid="color-picker-hex">{state.formats.hex}</div>
                ) : null}
              </div>
              <dl className="space-y-2" data-testid="color-picker-formats">
                {FORMAT_KEYS.map((k) => state.formats![k] ? (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                    <div className="flex items-center gap-3">
                      <dt className="text-xs font-medium uppercase text-muted-foreground w-12">{k}</dt>
                      <dd className="font-mono text-sm" data-testid={`color-picker-format-${k}`}>{state.formats![k]}</dd>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => copyFormat(state.formats![k]!)}
                      data-testid={`color-picker-copy-${k}`} aria-label={`copy ${k}`}>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null)}
              </dl>
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="color-picker-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="color-picker-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
