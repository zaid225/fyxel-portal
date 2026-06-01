// PDF Rotate (pdf.rotate).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfRotatePageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfRotatePage({ category, tool }: PdfRotatePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [degrees, setDegrees] = useState('90');
  const [ranges, setRanges] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.rotate', toolSlug: slug, inputs: { pdf, degrees: Number(degrees), ranges } });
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
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="prot-pdf" label={t('pdf_rotate.pdf_label')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="prot-deg">{t('pdf_rotate.degrees_label')}</Label>
              <Select value={degrees} onValueChange={setDegrees}><SelectTrigger id="prot-deg" data-testid="prot-deg"><SelectValue /></SelectTrigger>
                <SelectContent>{['90', '180', '270'].map((d) => <SelectItem key={d} value={d}>{d}°</SelectItem>)}</SelectContent></Select>
            </div>
            <div className="space-y-2"><Label htmlFor="prot-ranges">{t('pdf_rotate.ranges_label')}</Label>
              <Input id="prot-ranges" data-testid="prot-ranges" value={ranges} onChange={(e) => setRanges(e.target.value)} className="font-mono" placeholder={t('pdf_rotate.ranges_placeholder')} />
            </div>
          </div>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="prot-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="prot-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="rotated.pdf" data-testid="prot-download"><Download className="h-4 w-4" />{t('pdf_rotate.download_cta')}</a></Button>
              {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="prot-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="prot-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
