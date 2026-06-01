// Percentage Calculator page (math.percentage_calculator).
//
// Three modes: X% of Y · X is what % of Y · % change between old & new.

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
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODES = ['of', 'ratio', 'change'] as const;
type Mode = (typeof MODES)[number];

export interface PercentageCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function PercentageCalculatorPage({ category, tool }: PercentageCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  result: number | null;
  mode: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', result: null, mode: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<Mode>('of');
  const [a, setA] = useState('20');
  const [b, setB] = useState('200');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = { mode };
    if (mode === 'of') { inputs.percent = Number(a); inputs.total = Number(b); }
    else if (mode === 'ratio') { inputs.part = Number(a); inputs.total = Number(b); }
    else { inputs.old = Number(a); inputs.new = Number(b); }
    const result = await mathRunner.run({
      toolId: 'math.percentage_calculator',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        result: typeof o.result === 'number' ? o.result : null,
        mode: typeof o.mode === 'string' ? o.mode : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (state.result === null) return;
    try { await navigator.clipboard.writeText(String(state.result)); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const labelA = mode === 'of' ? 'percent_label' : mode === 'ratio' ? 'part_label' : 'old_label';
  const labelB = mode === 'of' ? 'total_label' : mode === 'ratio' ? 'total_label' : 'new_label';
  const suffix = mode === 'of' ? '' : '%';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="pc-mode">{t('percentage_calculator.mode_label')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as Mode)}>
              <SelectTrigger id="pc-mode" data-testid="pc-mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                {MODES.map((m) => <SelectItem key={m} value={m}>{t(`percentage_calculator.mode_options.${m}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pc-a">{t(`percentage_calculator.${labelA}`)}</Label>
              <Input id="pc-a" data-testid="pc-a" type="number" value={a} onChange={(e) => setA(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pc-b">{t(`percentage_calculator.${labelB}`)}</Label>
              <Input id="pc-b" data-testid="pc-b" type="number" value={b} onChange={(e) => setB(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="pc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="pc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.result !== null ? (
            <>
              <div data-testid="pc-result" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-3xl tabular-nums">{state.result}{suffix}</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="pc-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="pc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="pc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
