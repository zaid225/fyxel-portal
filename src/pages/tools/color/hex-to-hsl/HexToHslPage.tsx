// Hex to HSL page (color.hex_to_hsl).
//
// Single hex Input + Run + swatch + 4 channel chips. Runner:
// { hex } → { h, s, l, a, hsl }.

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

export interface HexToHslPageProps { category: PublicCategory; tool: PublicTool; }
export default function HexToHslPage({ category, tool }: HexToHslPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hsl: string | null;
  h: number | null;
  s: number | null;
  l: number | null;
  a: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', hsl: null, h: null, s: null, l: null, a: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [hex, setHex] = useState('#3b82f6');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await colorConverterRunner.run({
      toolId: 'color.hex_to_hsl',
      toolSlug: toolFullSlug,
      inputs: { hex },
    });
    if (result.ok) {
      const h = typeof result.outputs.h === 'number' ? result.outputs.h : null;
      const s = typeof result.outputs.s === 'number' ? result.outputs.s : null;
      const l = typeof result.outputs.l === 'number' ? result.outputs.l : null;
      const a = typeof result.outputs.a === 'number' ? result.outputs.a : null;
      const hsl = typeof result.outputs.hsl === 'string' ? result.outputs.hsl : null;
      setState({ status: 'success', h, s, l, a, hsl, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopy() {
    if (state.hsl === null) return;
    try { await navigator.clipboard.writeText(state.hsl); toast.success(t('shell.copied')); }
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
            <Label htmlFor="hex-to-hsl-hex">{t('hex_to_hsl.hex_label')}</Label>
            <Input id="hex-to-hsl-hex" data-testid="hex-to-hsl-hex" type="text"
              value={hex} onChange={(e) => setHex(e.target.value)}
              placeholder={t('hex_to_hsl.hex_placeholder')} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('hex_to_hsl.help')}</p>
          </div>
          <div>
            <Button data-testid="hex-to-hsl-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="hex-to-hsl-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.hsl !== null ? (
            <>
              <div className="flex items-center gap-4">
                <div data-testid="hex-to-hsl-swatch" className="h-20 w-20 rounded-md border shadow-sm"
                  style={{ backgroundColor: state.hsl }} aria-label="color preview" />
                <div className="space-y-1">
                  <div className="font-mono text-lg" data-testid="hex-to-hsl-hsl-string">{state.hsl}</div>
                  <div className="text-xs text-muted-foreground">{hex}</div>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="hex-to-hsl-channels">
                {[['H', state.h, '°'], ['S', state.s, '%'], ['L', state.l, '%'], ['A', state.a, '']].map(([k, v, unit]) => (
                  <div key={k as string} className="rounded-md border bg-muted/20 px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="font-mono text-xl tabular-nums">{v !== null ? `${v}${unit ?? ''}` : '—'}</dd>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="hex-to-hsl-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('hex_to_hsl.copy_hsl')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="hex-to-hsl-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="hex-to-hsl-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
