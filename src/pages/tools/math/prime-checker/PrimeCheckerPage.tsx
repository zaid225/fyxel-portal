// Prime Checker page (math.prime_checker).
//
// Runner: { number: int } → { number, is_prime, next_prime, previous_prime, factors[] }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PrimeCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PrimeCheckerPage({ category, tool }: PrimeCheckerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  number: number | null;
  isPrime: boolean | null;
  nextPrime: number | null;
  prevPrime: number | null;
  factors: number[];
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', number: null, isPrime: null, nextPrime: null, prevPrime: null,
  factors: [], errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [number, setNumber] = useState('17');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    const n = Number(number);
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.prime_checker',
      toolSlug: toolFullSlug,
      inputs: { number: n },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        number: typeof o.number === 'number' ? o.number : null,
        isPrime: typeof o.is_prime === 'boolean' ? o.is_prime : null,
        nextPrime: typeof o.next_prime === 'number' ? o.next_prime : null,
        prevPrime: typeof o.previous_prime === 'number' ? o.previous_prime : null,
        factors: Array.isArray(o.factors) ? (o.factors as number[]) : [],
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
          <div className="space-y-2">
            <Label htmlFor="prime-checker-number">{t('prime_checker.number_label')}</Label>
            <Input
              id="prime-checker-number" data-testid="prime-checker-number"
              value={number} onChange={(e) => setNumber(e.target.value)}
              placeholder={t('prime_checker.number_placeholder')}
              className="font-mono text-base" inputMode="numeric"
            />
            <p className="text-xs text-muted-foreground">{t('prime_checker.help')}</p>
          </div>
          <Button data-testid="prime-checker-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Play className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('prime_checker.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="prime-checker-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.isPrime !== null ? (
            <>
              <div
                data-testid="prime-checker-verdict"
                data-is-prime={state.isPrime ? 'true' : 'false'}
                className={`flex items-center gap-3 rounded-md border p-4 ${state.isPrime ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-rose-500/30 bg-rose-500/5'}`}
              >
                {state.isPrime ? (
                  <CheckCircle2 className="h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <XCircle className="h-8 w-8 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                )}
                <div>
                  <div className="text-2xl font-semibold tabular-nums">{state.number}</div>
                  <div className={`text-sm font-medium ${state.isPrime ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {state.isPrime ? t('prime_checker.verdict_prime') : t('prime_checker.verdict_not_prime')}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {state.prevPrime !== null ? (
                  <div className="rounded-md border p-3" data-testid="prime-checker-prev">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('prime_checker.prev_label')}</div>
                    <div className="text-lg font-mono tabular-nums">{state.prevPrime}</div>
                  </div>
                ) : null}
                {state.nextPrime !== null ? (
                  <div className="rounded-md border p-3" data-testid="prime-checker-next">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{t('prime_checker.next_label')}</div>
                    <div className="text-lg font-mono tabular-nums">{state.nextPrime}</div>
                  </div>
                ) : null}
              </div>

              {!state.isPrime && state.factors.length > 0 ? (
                <div className="space-y-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('prime_checker.factors_label')}
                  </Label>
                  <div className="flex flex-wrap gap-1.5" data-testid="prime-checker-factors">
                    {state.factors.map((f, i) => (
                      <Badge key={`${f}-${i}`} variant="outline" className="font-mono">{f}</Badge>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="prime-checker-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
