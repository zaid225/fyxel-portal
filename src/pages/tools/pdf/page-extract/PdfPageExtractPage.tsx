// PDF Page Extract (pdf.page_extract).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfPageExtractPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfPageExtractPage({ category, tool }: PdfPageExtractPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pageCount: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pageCount: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [ranges, setRanges] = useState('1');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.page_extract', toolSlug: slug, inputs: { pdf, ranges } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, pageCount: typeof o.page_count === 'number' ? o.page_count : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pext-pdf" label={t('pdf_page_extract.pdf_label')} />
          <div className="space-y-2"><Label htmlFor="pext-ranges">{t('pdf_page_extract.ranges_label')}</Label>
            <Input id="pext-ranges" data-testid="pext-ranges" value={ranges} onChange={(e) => setRanges(e.target.value)} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('pdf_page_extract.ranges_help')}</p>
          </div>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="pext-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pext-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="extracted.pdf" data-testid="pext-download"><Download className="h-4 w-4" />{t('pdf_page_extract.download_cta')}</a></Button>
              {state.pageCount !== null ? <span className="text-xs text-muted-foreground" data-testid="pext-pages">{t('pdf_page_extract.pages_chip', { n: state.pageCount })}</span> : null}
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="pext-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
