// Timezone Converter page (time_date.timezone_converter).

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
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TimezoneConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TimezoneConverterPage({ category, tool }: TimezoneConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  converted: string | null;
  utc: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', converted: null, utc: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [datetime, setDatetime] = useState(new Date().toISOString().slice(0, 16));
  const [fromTz, setFromTz] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [toTz, setToTz] = useState('UTC');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await timeDateRunner.run({
      toolId: 'time_date.timezone_converter',
      toolSlug: toolFullSlug,
      inputs: { datetime, from_tz: fromTz, to_tz: toTz },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        converted: typeof o.converted === 'string' ? o.converted : null,
        utc: typeof o.utc === 'string' ? o.utc : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.converted) return;
    try { await navigator.clipboard.writeText(state.converted); toast.success(t('shell.copied')); }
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
            <Label htmlFor="tzc-datetime">{t('timezone_converter.datetime_label')}</Label>
            <Input id="tzc-datetime" data-testid="tzc-datetime" type="datetime-local" value={datetime}
              onChange={(e) => setDatetime(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="tzc-from">{t('timezone_converter.from_tz_label')}</Label>
              <Input id="tzc-from" data-testid="tzc-from" type="text" value={fromTz}
                onChange={(e) => setFromTz(e.target.value)} className="font-mono"
                placeholder="America/New_York" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tzc-to">{t('timezone_converter.to_tz_label')}</Label>
              <Input id="tzc-to" data-testid="tzc-to" type="text" value={toTz}
                onChange={(e) => setToTz(e.target.value)} className="font-mono"
                placeholder="UTC" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('timezone_converter.help')}</p>
          <div>
            <Button data-testid="tzc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="tzc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.converted ? (
            <>
              <div data-testid="tzc-result" className="rounded-md border bg-muted/30 p-6 text-center">
                <div className="text-xs text-muted-foreground">{toTz}</div>
                <div className="mt-1 font-mono text-2xl tabular-nums">{state.converted}</div>
                {state.utc ? <div className="mt-2 text-xs text-muted-foreground">UTC: {state.utc}</div> : null}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="tzc-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="tzc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="tzc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
