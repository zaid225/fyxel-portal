// Scientific Notation page (math.scientific_notation).
//
// number ↔ scientific notation (configurable precision).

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

const DIRS = ['to_scientific', 'to_number'] as const;
type Dir = (typeof DIRS)[number];

export interface ScientificNotationPageProps { category: PublicCategory; tool: PublicTool; }
export default function ScientificNotationPage({ category, tool }: ScientificNotationPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', output: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [direction, setDirection] = useState<Dir>('to_scientific');
  const [value, setValue] = useState('299792458');
  const [precision, setPrecision] = useState('6');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const input = direction === 'to_scientific' ? Number(value) : value;
    const result = await mathRunner.run({
      toolId: 'math.scientific_notation',
      toolSlug: toolFullSlug,
      inputs: { direction, value: input, precision: Number(precision) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const out = direction === 'to_scientific'
        ? (typeof o.scientific === 'string' ? o.scientific : null)
        : (typeof o.value === 'number' ? String(o.value) : null);
      setState({ status: 'success', output: out, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.output) return;
    try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="sn-dir">{t('scientific_notation.direction_label')}</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as Dir)}>
                <SelectTrigger id="sn-dir" data-testid="sn-dir"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DIRS.map((d) => <SelectItem key={d} value={d}>{t(`scientific_notation.direction_options.${d}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="sn-value">{t('scientific_notation.value_label')}</Label>
              <Input id="sn-value" data-testid="sn-value" type="text" value={value}
                onChange={(e) => setValue(e.target.value)} className="font-mono" />
            </div>
          </div>
          {direction === 'to_scientific' ? (
            <div className="space-y-2 sm:w-1/3">
              <Label htmlFor="sn-precision">{t('scientific_notation.precision_label')}</Label>
              <Input id="sn-precision" data-testid="sn-precision" type="number" min={0} max={20} step={1}
                value={precision} onChange={(e) => setPrecision(e.target.value)} />
            </div>
          ) : null}
          <div>
            <Button data-testid="sn-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="sn-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <div data-testid="sn-result" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-3xl tabular-nums">{state.output}</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="sn-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="sn-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="sn-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
