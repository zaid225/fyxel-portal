// HSL to Hex page (color.hsl_to_hex).
//
// Single hsl Input + Run + swatch + hex chip. Runner accepts an `hsl`
// string OR { h, s, l, a } object. Output: { hex, hex_upper, hex_with_alpha }.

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

export interface HslToHexPageProps { category: PublicCategory; tool: PublicTool; }
export default function HslToHexPage({ category, tool }: HslToHexPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hex: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', hex: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [hsl, setHsl] = useState('hsl(217, 91%, 60%)');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await colorConverterRunner.run({
      toolId: 'color.hsl_to_hex',
      toolSlug: toolFullSlug,
      inputs: { hsl },
    });
    if (result.ok) {
      const hex = typeof result.outputs.hex === 'string' ? result.outputs.hex : null;
      setState({ status: 'success', hex, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.hex === null) return;
    try { await navigator.clipboard.writeText(state.hex); toast.success(t('shell.copied')); }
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
          <div className="space-y-2">
            <Label htmlFor="hsl-to-hex-hsl">{t('hsl_to_hex.hsl_label')}</Label>
            <Input id="hsl-to-hex-hsl" data-testid="hsl-to-hex-hsl" type="text"
              value={hsl} onChange={(e) => setHsl(e.target.value)}
              placeholder={t('hsl_to_hex.hsl_placeholder')} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('hsl_to_hex.help')}</p>
          </div>
          <div>
            <Button data-testid="hsl-to-hex-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="hsl-to-hex-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.hex !== null ? (
            <>
              <div className="flex items-center gap-4">
                <div data-testid="hsl-to-hex-swatch" className="h-20 w-20 rounded-md border shadow-sm"
                  style={{ backgroundColor: state.hex }} aria-label="color preview" />
                <div className="space-y-1">
                  <div className="font-mono text-2xl uppercase" data-testid="hsl-to-hex-hex">{state.hex}</div>
                  <div className="text-xs text-muted-foreground">{hsl}</div>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="hsl-to-hex-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('hsl_to_hex.copy_hex')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="hsl-to-hex-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="hsl-to-hex-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
