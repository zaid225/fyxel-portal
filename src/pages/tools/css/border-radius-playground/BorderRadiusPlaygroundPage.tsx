// Border Radius Playground page (css.border_radius_playground).
//
// Mode select (uniform | corners) + unit select + 1 or 4 numeric inputs.
// Runner returns { css, value, mode }. Page shows live preview box with
// the radius applied + the CSS string with copy button.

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

const MODE_OPTIONS = ['uniform', 'corners'] as const;
type Mode = (typeof MODE_OPTIONS)[number];
const UNIT_OPTIONS = ['px', '%', 'rem', 'em'] as const;
type Unit = (typeof UNIT_OPTIONS)[number];

export interface BorderRadiusPlaygroundPageProps { category: PublicCategory; tool: PublicTool; }
export default function BorderRadiusPlaygroundPage({ category, tool }: BorderRadiusPlaygroundPageProps) {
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
  value: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', css: null, value: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<Mode>('uniform');
  const [unit, setUnit] = useState<Unit>('px');
  const [radius, setRadius] = useState('16');
  const [tl, setTl] = useState('16');
  const [tr, setTr] = useState('4');
  const [br, setBr] = useState('16');
  const [bl, setBl] = useState('4');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = { mode, unit };
    if (mode === 'uniform') inputs.radius = Number(radius);
    else {
      inputs.top_left = Number(tl);
      inputs.top_right = Number(tr);
      inputs.bottom_right = Number(br);
      inputs.bottom_left = Number(bl);
    }
    const result = await cssRunner.run({
      toolId: 'css.border_radius_playground',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      const css = typeof result.outputs.css === 'string' ? result.outputs.css : null;
      const value = typeof result.outputs.value === 'string' ? result.outputs.value : null;
      setState({ status: 'success', css, value, errorCode: null, errorMessage: null, durationMs: result.durationMs });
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
              <Label htmlFor="brp-mode">{t('border_radius_playground.mode_label')}</Label>
              <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
                <SelectTrigger id="brp-mode" data-testid="brp-mode"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {MODE_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{t(`border_radius_playground.mode_options.${opt}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="brp-unit">{t('border_radius_playground.unit_label')}</Label>
              <Select value={unit} onValueChange={(v) => setUnit(v as Unit)}>
                <SelectTrigger id="brp-unit" data-testid="brp-unit"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {UNIT_OPTIONS.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {mode === 'uniform' ? (
            <div className="space-y-2 sm:w-1/2">
              <Label htmlFor="brp-radius">{t('border_radius_playground.radius_label')}</Label>
              <Input id="brp-radius" data-testid="brp-radius" type="number" inputMode="numeric" min={0} step={1}
                value={radius} onChange={(e) => setRadius(e.target.value)} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="brp-tl">{t('border_radius_playground.tl_label')}</Label>
                <Input id="brp-tl" data-testid="brp-tl" type="number" min={0} step={1} value={tl} onChange={(e) => setTl(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="brp-tr">{t('border_radius_playground.tr_label')}</Label>
                <Input id="brp-tr" data-testid="brp-tr" type="number" min={0} step={1} value={tr} onChange={(e) => setTr(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="brp-br">{t('border_radius_playground.br_label')}</Label>
                <Input id="brp-br" data-testid="brp-br" type="number" min={0} step={1} value={br} onChange={(e) => setBr(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="brp-bl">{t('border_radius_playground.bl_label')}</Label>
                <Input id="brp-bl" data-testid="brp-bl" type="number" min={0} step={1} value={bl} onChange={(e) => setBl(e.target.value)} />
              </div>
            </div>
          )}
          <div>
            <Button data-testid="brp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="brp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.value !== null ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('border_radius_playground.preview_heading')}</CardTitle></CardHeader>
            <CardContent>
              <div className="flex items-center justify-center bg-muted/20 p-8 rounded-md border">
                <div
                  data-testid="brp-preview"
                  className="h-40 w-60 bg-gradient-to-br from-blue-500 to-purple-600 shadow-lg"
                  style={{ borderRadius: state.value }}
                />
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="brp-css"
                className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {state.css}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="brp-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="brp-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="brp-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
