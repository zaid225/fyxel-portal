// Fibonacci Sequence page (math.fibonacci_sequence).
//
// Runner: { count?: int=10, start_index?: int=0 } → { sequence: string[], count, start_index, last_index }
// Uses BigInt for arbitrary-precision past F(78).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, Sigma } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface FibonacciSequencePageProps { category: PublicCategory; tool: PublicTool; }
export default function FibonacciSequencePage({ category, tool }: FibonacciSequencePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  sequence: string[];
  startIndex: number | null;
  lastIndex: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', sequence: [], startIndex: null, lastIndex: null,
  errorCode: null, errorMessage: null, durationMs: null,
};

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('20');
  const [startIndex, setStartIndex] = useState('0');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.fibonacci_sequence',
      toolSlug: toolFullSlug,
      inputs: { count: Number(count), start_index: Number(startIndex) },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        sequence: Array.isArray(o.sequence) ? (o.sequence as string[]) : [],
        startIndex: typeof o.start_index === 'number' ? o.start_index : null,
        lastIndex: typeof o.last_index === 'number' ? o.last_index : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopyAll() {
    if (state.sequence.length === 0) return;
    try { await navigator.clipboard.writeText(state.sequence.join(', ')); toast.success(t('shell.copied')); }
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
              <Label htmlFor="fib-count">{t('fibonacci_sequence.count_label')}</Label>
              <Input
                id="fib-count" data-testid="fib-count" value={count}
                onChange={(e) => setCount(e.target.value)} inputMode="numeric"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">{t('fibonacci_sequence.count_help')}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="fib-start">{t('fibonacci_sequence.start_label')}</Label>
              <Input
                id="fib-start" data-testid="fib-start" value={startIndex}
                onChange={(e) => setStartIndex(e.target.value)} inputMode="numeric"
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">{t('fibonacci_sequence.start_help')}</p>
            </div>
          </div>
          <Button data-testid="fib-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Sigma className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('fibonacci_sequence.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="fib-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.sequence.length > 0 ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge variant="outline" data-testid="fib-range">
                  {t('fibonacci_sequence.range_chip', {
                    start: state.startIndex ?? 0,
                    end: state.lastIndex ?? 0,
                  })}
                </Badge>
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopyAll} data-testid="fib-copy">
                  <Copy className="h-3.5 w-3.5" />
                  {t('shell.copy_output')}
                </Button>
              </div>

              <div className="space-y-1 max-h-[60vh] overflow-auto rounded-md border bg-muted/20 p-3" data-testid="fib-list">
                {state.sequence.map((value, idx) => (
                  <div key={`${idx}-${value}`} className="flex items-baseline gap-3 font-mono text-sm" data-testid={`fib-item-${idx}`}>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground w-16 shrink-0">
                      F({(state.startIndex ?? 0) + idx})
                    </span>
                    <span className="break-all">{value}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="fib-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
