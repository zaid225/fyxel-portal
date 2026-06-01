// ISO Date Formatter page (time_date.iso_date_formatter).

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
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['iso', 'iso_date_only', 'iso_no_ms', 'iso_compact', 'rfc2822', 'unix_seconds', 'unix_ms'] as const;
type Format = (typeof FORMATS)[number];

export interface IsoDateFormatterPageProps { category: PublicCategory; tool: PublicTool; }
export default function IsoDateFormatterPage({ category, tool }: IsoDateFormatterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  formatted: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', formatted: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [datetime, setDatetime] = useState(new Date().toISOString());
  const [format, setFormat] = useState<Format>('iso');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await timeDateRunner.run({
      toolId: 'time_date.iso_date_formatter',
      toolSlug: toolFullSlug,
      inputs: { datetime, format },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        formatted: typeof o.formatted === 'string' ? o.formatted : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.formatted) return;
    try { await navigator.clipboard.writeText(state.formatted); toast.success(t('shell.copied')); }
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
            <Label htmlFor="idf-datetime">{t('iso_date_formatter.datetime_label')}</Label>
            <Input id="idf-datetime" data-testid="idf-datetime" type="text" value={datetime}
              onChange={(e) => setDatetime(e.target.value)} className="font-mono" />
          </div>
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="idf-format">{t('iso_date_formatter.format_label')}</Label>
            <Select value={format} onValueChange={(v) => setFormat(v as Format)}>
              <SelectTrigger id="idf-format" data-testid="idf-format"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FORMATS.map((f) => <SelectItem key={f} value={f}>{t(`iso_date_formatter.format_options.${f}`)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Button data-testid="idf-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="idf-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.formatted !== null ? (
            <>
              <div data-testid="idf-result" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-xl tabular-nums break-all">{state.formatted}</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="idf-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="idf-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="idf-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
