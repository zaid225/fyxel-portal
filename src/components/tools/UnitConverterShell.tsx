// Shared shell for the 7 math unit converters (length, weight, temp,
// volume, area, speed, data_size). All have identical UX:
//   value + from select + to select + Run → result chip + copy.
//
// Per-tool pages compose this with their own tool_id, runner, units list,
// and i18n key namespace.

import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, ArrowLeftRight } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { RunnerModule } from '@/lib/runners/types';
import { recordToolRun } from '@/lib/sharing/share-snapshot';
import { useToolRestore } from '@/hooks/useToolRestore';

export interface UnitOption { value: string; }
export interface UnitConverterShellProps {
  toolId: string;
  toolFullSlug: string;
  runner: RunnerModule;
  units: readonly UnitOption[];
  defaultFrom: string;
  defaultTo: string;
  defaultValue: string;
  i18nNamespace: string; // e.g. 'length_converter' — used to pull labels
  testidPrefix: string;  // e.g. 'lc'
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  result: string | null;
  fromUnit: string | null;
  toUnit: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', result: null, fromUnit: null, toUnit: null, errorCode: null, errorMessage: null, durationMs: null };

export function UnitConverterShell({
  toolId, toolFullSlug, runner, units, defaultFrom, defaultTo, defaultValue,
  i18nNamespace, testidPrefix,
}: UnitConverterShellProps) {
  const { t } = useTranslation('tools');
  const [value, setValue] = useState(defaultValue);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const [state, setState] = useState<RunState>(INITIAL);

  // History "Restore": snapshot shape is { value: number, from, to } (see
  // recordToolRun below). Units are validated against this converter's own
  // list so a foreign/corrupt entry can't leave a Select unrenderable.
  useToolRestore(
    toolFullSlug,
    useCallback((input: Record<string, unknown>) => {
      const { value: v, from: f, to: target } = input;
      if (typeof v === 'number' && Number.isFinite(v)) setValue(String(v));
      else if (typeof v === 'string') setValue(v);
      if (typeof f === 'string' && units.some((u) => u.value === f)) setFrom(f);
      if (typeof target === 'string' && units.some((u) => u.value === target)) setTo(target);
    }, [units]),
  );

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await runner.run({
      toolId, toolSlug: toolFullSlug,
      inputs: { value: Number(value), from, to },
    });
    if (result.ok) {
      const v = result.outputs.value;
      const resolvedFrom = typeof result.outputs.from === 'string' ? result.outputs.from : from;
      const resolvedTo = typeof result.outputs.to === 'string' ? result.outputs.to : to;
      setState({
        status: 'success',
        result: v === undefined || v === null ? null : String(v),
        fromUnit: resolvedFrom,
        toUnit: resolvedTo,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
      // Capture the run so "Share this tool" mints a non-blank share.
      recordToolRun(toolFullSlug, {
        inputSnapshot: { value: Number(value), from, to },
        outputSnapshot: { value: v, from: resolvedFrom, to: resolvedTo },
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
  function swap() {
    setFrom(to); setTo(from);
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor={`${testidPrefix}-value`}>{t(`${i18nNamespace}.value_label`)}</Label>
            <Input id={`${testidPrefix}-value`} data-testid={`${testidPrefix}-value`} type="number"
              inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr] items-end">
            <div className="space-y-2">
              <Label htmlFor={`${testidPrefix}-from`}>{t(`${i18nNamespace}.from_label`)}</Label>
              <Select value={from} onValueChange={setFrom}>
                <SelectTrigger id={`${testidPrefix}-from`} data-testid={`${testidPrefix}-from`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {units.map((u) => <SelectItem key={u.value} value={u.value}>{t(`${i18nNamespace}.unit_options.${u.value}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={swap} data-testid={`${testidPrefix}-swap`} className="gap-1" aria-label={t(`${i18nNamespace}.swap_aria`)}>
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <div className="space-y-2">
              <Label htmlFor={`${testidPrefix}-to`}>{t(`${i18nNamespace}.to_label`)}</Label>
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger id={`${testidPrefix}-to`} data-testid={`${testidPrefix}-to`}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {units.map((u) => <SelectItem key={u.value} value={u.value}>{t(`${i18nNamespace}.unit_options.${u.value}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button data-testid={`${testidPrefix}-run`} size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid={`${testidPrefix}-error`}>
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.result !== null ? (
            <>
              <div data-testid={`${testidPrefix}-result`} className="rounded-md border bg-muted/30 p-6 text-center font-mono text-3xl tabular-nums">
                {state.result}
                {state.toUnit ? <span className="ml-2 text-base text-muted-foreground">{t(`${i18nNamespace}.unit_options.${state.toUnit}`, { defaultValue: state.toUnit })}</span> : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid={`${testidPrefix}-copy`} className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid={`${testidPrefix}-duration`}>{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
