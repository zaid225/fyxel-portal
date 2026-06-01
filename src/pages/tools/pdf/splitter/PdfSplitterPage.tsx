// PDF Splitter (pdf.splitter).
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

export interface PdfSplitterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfSplitterPage({ category, tool }: PdfSplitterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pageCount: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pageCount: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [ranges, setRanges] = useState('1-3');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.splitter', toolSlug: slug, inputs: { pdf, ranges } });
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
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="psplit-pdf" label={t('pdf_splitter.pdf_label')} />
          <div className="space-y-2"><Label htmlFor="psplit-ranges">{t('pdf_splitter.ranges_label')}</Label>
            <Input id="psplit-ranges" data-testid="psplit-ranges" value={ranges} onChange={(e) => setRanges(e.target.value)} className="font-mono" placeholder="1-3,5,7-9" />
            <p className="text-xs text-muted-foreground">{t('pdf_splitter.ranges_help')}</p>
          </div>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="psplit-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="psplit-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="split.pdf" data-testid="psplit-download"><Download className="h-4 w-4" />{t('pdf_splitter.download_cta')}</a></Button>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.pageCount !== null ? <span data-testid="psplit-pages">{t('pdf_splitter.pages_chip', { n: state.pageCount })}</span> : null}
                {state.ms !== null ? <span data-testid="psplit-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="psplit-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
