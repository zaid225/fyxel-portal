// Roman Numeral Converter page (math.roman_numeral_converter).
//
// integer ↔ Roman numeral (1..3999).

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

const DIRS = ['to_roman', 'to_integer'] as const;
type Dir = (typeof DIRS)[number];

export interface RomanNumeralConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function RomanNumeralConverterPage({ category, tool }: RomanNumeralConverterPageProps) {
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
  const [direction, setDirection] = useState<Dir>('to_roman');
  const [value, setValue] = useState('2026');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const input = direction === 'to_roman' ? Number(value) : value;
    const result = await mathRunner.run({
      toolId: 'math.roman_numeral_converter',
      toolSlug: toolFullSlug,
      inputs: { direction, value: input },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const out = direction === 'to_roman'
        ? (typeof o.roman === 'string' ? o.roman : null)
        : (typeof o.integer === 'number' ? String(o.integer) : null);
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="rnc-dir">{t('roman_numeral_converter.direction_label')}</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as Dir)}>
                <SelectTrigger id="rnc-dir" data-testid="rnc-dir"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DIRS.map((d) => <SelectItem key={d} value={d}>{t(`roman_numeral_converter.direction_options.${d}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="rnc-value">{t('roman_numeral_converter.value_label')}</Label>
              <Input id="rnc-value" data-testid="rnc-value"
                type={direction === 'to_roman' ? 'number' : 'text'}
                min={direction === 'to_roman' ? 1 : undefined}
                max={direction === 'to_roman' ? 3999 : undefined}
                value={value} onChange={(e) => setValue(e.target.value)} className="font-mono uppercase" />
            </div>
          </div>
          <div>
            <Button data-testid="rnc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rnc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.output !== null ? (
            <>
              <div data-testid="rnc-result" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-3xl tabular-nums uppercase">{state.output}</div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="rnc-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="rnc-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rnc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
