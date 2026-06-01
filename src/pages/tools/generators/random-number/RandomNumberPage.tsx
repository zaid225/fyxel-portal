// Random Number page (generators.random_number).
//
// min + max + float toggle + count → numbers[] via secure RNG.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RandomNumberPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomNumberPage({ category, tool }: RandomNumberPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  numbers: readonly number[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', numbers: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [min, setMin] = useState('1');
  const [max, setMax] = useState('100');
  const [float, setFloat] = useState(false);
  const [count, setCount] = useState('1');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await randomDataRunner.run({
      toolId: 'generators.random_number',
      toolSlug: toolFullSlug,
      inputs: { min: Number(min), max: Number(max), float, count: Number(count) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const list = Array.isArray(o.numbers) ? o.numbers.filter((x): x is number => typeof x === 'number') : null;
      setState({ status: 'success', numbers: list, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.numbers) return;
    try { await navigator.clipboard.writeText(state.numbers.join('\n')); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="rn-min">{t('random_number.min_label')}</Label>
              <Input id="rn-min" data-testid="rn-min" type="number" value={min} onChange={(e) => setMin(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rn-max">{t('random_number.max_label')}</Label>
              <Input id="rn-max" data-testid="rn-max" type="number" value={max} onChange={(e) => setMax(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rn-count">{t('random_number.count_label')}</Label>
              <Input id="rn-count" data-testid="rn-count" type="number" min={1} max={1000} step={1} value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="rn-float" data-testid="rn-float" checked={float} onCheckedChange={(v) => setFloat(v === true)} />
              <Label htmlFor="rn-float">{t('random_number.float_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="rn-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rn-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.numbers ? (
            <>
              {state.numbers.length === 1 ? (
                <div data-testid="rn-output" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-4xl tabular-nums">{state.numbers[0]}</div>
              ) : (
                <pre data-testid="rn-output" className="max-h-80 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono">{state.numbers.join('\n')}</pre>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="rn-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  <span data-testid="rn-count-chip">{t('random_number.count_chip', { n: state.numbers.length })}</span>
                  {state.durationMs !== null ? <span data-testid="rn-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rn-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
