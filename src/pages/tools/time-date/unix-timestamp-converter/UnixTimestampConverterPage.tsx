// Unix Timestamp Converter page (time_date.unix_timestamp_converter).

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

const DIRS = ['to_iso', 'to_unix'] as const;
type Dir = (typeof DIRS)[number];

export interface UnixTimestampConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function UnixTimestampConverterPage({ category, tool }: UnixTimestampConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', outputs: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [direction, setDirection] = useState<Dir>('to_iso');
  const [value, setValue] = useState(String(Math.floor(Date.now() / 1000)));
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = { direction };
    if (direction === 'to_iso') inputs.timestamp = Number(value);
    else inputs.iso = value;
    const result = await timeDateRunner.run({
      toolId: 'time_date.unix_timestamp_converter',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      setState({ status: 'success', outputs: result.outputs, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(v: unknown) {
    if (v === null || v === undefined) return;
    try { await navigator.clipboard.writeText(String(v)); toast.success(t('shell.copied')); }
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
              <Label htmlFor="utc-dir">{t('unix_timestamp_converter.direction_label')}</Label>
              <Select value={direction} onValueChange={(v) => {
                const dir = v as Dir;
                setDirection(dir);
                // Re-seed the value for the new mode — keeping the old one sent
                // a unix digit-string as `iso` (confusing "not a valid date").
                setValue(dir === 'to_iso' ? String(Math.floor(Date.now() / 1000)) : new Date().toISOString());
                setState(INITIAL);
              }}>
                <SelectTrigger id="utc-dir" data-testid="utc-dir"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DIRS.map((d) => <SelectItem key={d} value={d}>{t(`unix_timestamp_converter.direction_options.${d}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="utc-value">{direction === 'to_iso' ? t('unix_timestamp_converter.unix_label') : t('unix_timestamp_converter.iso_label')}</Label>
              <Input id="utc-value" data-testid="utc-value" type="text" value={value}
                onChange={(e) => setValue(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div>
            <Button data-testid="utc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="utc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.outputs ? (
            <dl className="space-y-2" data-testid="utc-output">
              {Object.entries(state.outputs).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 rounded-md border bg-muted/20 px-3 py-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <dt className="w-32 shrink-0 text-xs uppercase text-muted-foreground">{k}</dt>
                    <dd className="truncate font-mono text-sm" data-testid={`utc-${k}`}>{String(v)}</dd>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => copy(v)} aria-label={`copy ${k}`} className="h-6 w-6 p-0">
                    <Copy className="h-3 w-3" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="utc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
