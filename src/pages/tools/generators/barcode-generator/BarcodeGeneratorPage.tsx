// Barcode Generator (generators.barcode_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['CODE128', 'CODE39', 'EAN13', 'EAN8', 'UPC', 'ITF14', 'MSI', 'PHARMACODE', 'CODABAR'] as const;
type Format = (typeof FORMATS)[number];

export interface BarcodeGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function BarcodeGeneratorPage({ category, tool }: BarcodeGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('1234567890128');
  const [format, setFormat] = useState<Format>('CODE128');
  const [displayValue, setDisplayValue] = useState(true);
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await generatorsRunner.run({
      toolId: 'generators.barcode_generator', toolSlug: slug,
      inputs: { text, format, display_value: displayValue },
    });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.png_data_url === 'string' ? o.png_data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="bcg-text">{t('barcode_generator.text_label')}</Label>
            <Input id="bcg-text" data-testid="bcg-text" type="text" value={text} onChange={(e) => setText(e.target.value)} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('barcode_generator.help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2 sm:col-span-2"><Label htmlFor="bcg-format">{t('barcode_generator.format_label')}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as Format)}>
                <SelectTrigger id="bcg-format" data-testid="bcg-format"><SelectValue /></SelectTrigger>
                <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2 pb-2"><Checkbox id="bcg-display" data-testid="bcg-display" checked={displayValue} onCheckedChange={(v) => setDisplayValue(v === true)} /><Label htmlFor="bcg-display">{t('barcode_generator.display_value_label')}</Label></div>
          </div>
          <Button onClick={run} disabled={!text || state.status === 'running'} size="lg" className="gap-2" data-testid="bcg-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="bcg-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <div className="flex items-center justify-center rounded-md bg-white p-4 border"><img src={state.dataUrl} alt="barcode" data-testid="bcg-preview" /></div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download={`barcode-${format.toLowerCase()}.png`} data-testid="bcg-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="bcg-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="bcg-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
