// Number Base Converter page (math.number_base_converter).
//
// binary / octal / decimal / hex inter-conversion via runner.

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

const BASES = ['binary', 'octal', 'decimal', 'hex'] as const;
type Base = (typeof BASES)[number];

export interface NumberBaseConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function NumberBaseConverterPage({ category, tool }: NumberBaseConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  result: string | null;
  decimal: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', result: null, decimal: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [value, setValue] = useState('255');
  const [from, setFrom] = useState<Base>('decimal');
  const [to, setTo] = useState<Base>('hex');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await mathRunner.run({
      toolId: 'math.number_base_converter',
      toolSlug: toolFullSlug,
      inputs: { value, from, to },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        result: typeof o.value === 'string' ? o.value : null,
        decimal: typeof o.decimal_value === 'number' ? o.decimal_value : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.result) return;
    try { await navigator.clipboard.writeText(state.result); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nbc-value">{t('number_base_converter.value_label')}</Label>
            <Input id="nbc-value" data-testid="nbc-value" type="text" value={value}
              onChange={(e) => setValue(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="nbc-from">{t('number_base_converter.from_label')}</Label>
              <Select value={from} onValueChange={(v) => setFrom(v as Base)}>
                <SelectTrigger id="nbc-from" data-testid="nbc-from"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BASES.map((b) => <SelectItem key={b} value={b}>{t(`number_base_converter.base_options.${b}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="nbc-to">{t('number_base_converter.to_label')}</Label>
              <Select value={to} onValueChange={(v) => setTo(v as Base)}>
                <SelectTrigger id="nbc-to" data-testid="nbc-to"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BASES.map((b) => <SelectItem key={b} value={b}>{t(`number_base_converter.base_options.${b}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid="nbc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="nbc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.result !== null ? (
            <>
              <div data-testid="nbc-result" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-3xl tabular-nums uppercase">
                {state.result}
              </div>
              {state.decimal !== null ? <p className="text-xs text-muted-foreground" data-testid="nbc-decimal">{t('number_base_converter.decimal_chip', { n: state.decimal })}</p> : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="nbc-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="nbc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="nbc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
