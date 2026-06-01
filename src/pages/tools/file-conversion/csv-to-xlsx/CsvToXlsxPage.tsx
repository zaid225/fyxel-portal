// CSV → XLSX (file_conversion.csv_to_xlsx).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `Name,Score,Note\nAlice,90,Great\nBob,72,Solid\nCharlie,84,Improving`;

export interface CsvToXlsxPageProps { category: PublicCategory; tool: PublicTool; }
export default function CsvToXlsxPage({ category, tool }: CsvToXlsxPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [csv, setCsv] = useState(SAMPLE);
  const [sheet, setSheet] = useState('Sheet1');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.csv_to_xlsx', toolSlug: slug, inputs: { csv, sheet } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="csv2xlsx-csv">{t('csv_to_xlsx.csv_label')}</Label>
            <Textarea id="csv2xlsx-csv" data-testid="csv2xlsx-csv" rows={10} value={csv} onChange={(e) => setCsv(e.target.value)} className="font-mono text-sm resize-y" spellCheck={false} />
          </div>
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="csv2xlsx-sheet">{t('csv_to_xlsx.sheet_label')}</Label>
            <Input id="csv2xlsx-sheet" data-testid="csv2xlsx-sheet" type="text" value={sheet} onChange={(e) => setSheet(e.target.value)} />
          </div>
          <Button onClick={run} disabled={!csv || state.status === 'running'} size="lg" className="gap-2" data-testid="csv2xlsx-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="csv2xlsx-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="data.xlsx" data-testid="csv2xlsx-download"><Download className="h-4 w-4" />{t('csv_to_xlsx.download_cta')}</a></Button>
              {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="csv2xlsx-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="csv2xlsx-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
