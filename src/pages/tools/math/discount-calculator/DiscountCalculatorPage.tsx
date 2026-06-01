// Discount Calculator page (math.discount_calculator).
//
// original × (1 - discount%) → final + savings.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DiscountCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function DiscountCalculatorPage({ category, tool }: DiscountCalculatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  finalPrice: number | null;
  savings: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', finalPrice: null, savings: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [original, setOriginal] = useState('100');
  const [discount, setDiscount] = useState('25');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.discount_calculator',
      toolSlug: toolFullSlug,
      inputs: { original: Number(original), discount: Number(discount) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        finalPrice: typeof o.final_price === 'number' ? o.final_price : null,
        savings: typeof o.savings === 'number' ? o.savings : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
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
              <Label htmlFor="dc-orig">{t('discount_calculator.original_label')}</Label>
              <Input id="dc-orig" data-testid="dc-orig" type="number" min={0} step={0.01}
                value={original} onChange={(e) => setOriginal(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dc-pct">{t('discount_calculator.discount_label')}</Label>
              <Input id="dc-pct" data-testid="dc-pct" type="number" min={0} max={100} step={0.5}
                value={discount} onChange={(e) => setDiscount(e.target.value)} />
            </div>
          </div>
          <div>
            <Button data-testid="dc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="dc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.finalPrice !== null ? (
            <>
              <div className="rounded-md border bg-muted/30 p-6 text-center">
                <div className="text-xs text-muted-foreground">{t('discount_calculator.final_chip')}</div>
                <div data-testid="dc-final" className="font-mono text-4xl tabular-nums">{state.finalPrice}</div>
              </div>
              <div className="rounded-md border bg-muted/20 px-3 py-2 text-center">
                <div className="text-xs text-muted-foreground">{t('discount_calculator.savings_chip')}</div>
                <div data-testid="dc-savings" className="font-mono text-xl tabular-nums">{state.savings}</div>
              </div>
              {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="dc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="dc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
