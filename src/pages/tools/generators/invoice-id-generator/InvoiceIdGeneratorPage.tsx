// Invoice ID Generator page (generators.invoice_id_generator).
//
// count + prefix + start_number + padding + date_segment + separator → sequential invoice IDs.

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
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DATE_SEGMENTS = ['none', 'YYYY', 'YYYYMM', 'YYYYMMDD'] as const;
type DateSegment = (typeof DATE_SEGMENTS)[number];

const SEPARATORS = ['-', '/', 'none'] as const;
type InvoiceSeparator = (typeof SEPARATORS)[number];

export interface InvoiceIdGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InvoiceIdGeneratorPage({ category, tool }: InvoiceIdGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  items: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', items: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('10');
  const [prefix, setPrefix] = useState('INV');
  const [startNumber, setStartNumber] = useState('1001');
  const [padding, setPadding] = useState('5');
  const [dateSegment, setDateSegment] = useState<DateSegment>('none');
  const [separator, setSeparator] = useState<InvoiceSeparator>('-');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await generatorsRunner.run({
      toolId: 'generators.invoice_id_generator',
      toolSlug: toolFullSlug,
      inputs: {
        count: Number(count),
        prefix,
        start_number: Number(startNumber),
        padding: Number(padding),
        date_segment: dateSegment,
        separator,
      },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const items = Array.isArray(o.items) ? (o.items as unknown[]).filter((v): v is string => typeof v === 'string') : null;
      setState({ status: 'success', items, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  async function copyAll() {
    if (!state.items?.length) return;
    await copy(state.items.join('\n'));
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="iig-count">{t('invoice_id_generator.count_label')}</Label>
              <Input id="iig-count" type="number" min={1} max={200} step={1} value={count} onChange={(e) => setCount(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iig-prefix">{t('invoice_id_generator.prefix_label')}</Label>
              <Input id="iig-prefix" type="text" value={prefix} onChange={(e) => setPrefix(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iig-start-number">{t('invoice_id_generator.start_number_label')}</Label>
              <Input id="iig-start-number" type="number" min={0} step={1} value={startNumber} onChange={(e) => setStartNumber(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iig-padding">{t('invoice_id_generator.padding_label')}</Label>
              <Input id="iig-padding" type="number" min={1} max={10} step={1} value={padding} onChange={(e) => setPadding(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iig-date-segment">{t('invoice_id_generator.date_segment_label')}</Label>
              <Select value={dateSegment} onValueChange={(v) => setDateSegment(v as DateSegment)}>
                <SelectTrigger id="iig-date-segment"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {DATE_SEGMENTS.map((d) => (
                    <SelectItem key={d} value={d}>{t(`invoice_id_generator.date_segment_options.${d}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="iig-separator">{t('invoice_id_generator.separator_label')}</Label>
              <Select value={separator} onValueChange={(v) => setSeparator(v as InvoiceSeparator)}>
                <SelectTrigger id="iig-separator"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SEPARATORS.map((s) => (
                    <SelectItem key={s} value={s}>{t(`invoice_id_generator.separator_options.${s === 'none' ? 'none' : s}`)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Button size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
            {state.status === 'success' && state.items?.length ? (
              <Button variant="outline" size="sm" onClick={copyAll} className="gap-1">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('invoice_id_generator.copy_all')}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {state.status === 'success' && state.items && state.items.length > 0 ? (
            <div className="space-y-2">
              {state.items.map((item, i) => (
                <div key={i} className="flex items-center justify-between rounded-md border px-3 py-2 font-mono text-sm">
                  <span className="truncate">{item}</span>
                  <Button variant="ghost" size="sm" onClick={() => copy(item)} aria-label={`copy ${item}`} className="ml-2 h-7 w-7 shrink-0 p-0">
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              ))}
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
