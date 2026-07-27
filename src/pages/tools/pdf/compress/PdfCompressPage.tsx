// PDF Compress (pdf.compress).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfCompressPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfCompressPage({ category, tool }: PdfCompressPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; original: number | null; compressed: number | null; reduction: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, original: null, compressed: null, reduction: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.compress', toolSlug: slug, inputs: { pdf } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        original: typeof o.original_byte_size === 'number' ? o.original_byte_size : null,
        compressed: typeof o.compressed_byte_size === 'number' ? o.compressed_byte_size : null,
        reduction: typeof o.reduction_pct === 'number' ? o.reduction_pct : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pdfcmp-pdf" label={t('pdf_compress.pdf_label')} />
          <p className="text-xs text-muted-foreground">{t('pdf_compress.help')}</p>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="pdfcmp-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="pdfcmp-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="rounded-md border bg-muted/20 px-3 py-2"><div className="uppercase text-muted-foreground">{t('pdf_compress.original_chip')}</div><div className="font-mono tabular-nums" data-testid="pdfcmp-original">{state.original ?? 0}</div></div>
                <div className="rounded-md border bg-muted/20 px-3 py-2"><div className="uppercase text-muted-foreground">{t('pdf_compress.compressed_chip')}</div><div className="font-mono tabular-nums" data-testid="pdfcmp-compressed">{state.compressed ?? 0}</div></div>
                <div className={`rounded-md border px-3 py-2 ${state.reduction && state.reduction > 0 ? 'bg-green-500/10' : 'bg-muted/20'}`}><div className="uppercase text-muted-foreground">{t('pdf_compress.reduction_chip')}</div><div className="font-mono tabular-nums" data-testid="pdfcmp-reduction">{state.reduction ?? 0}%</div></div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="compressed.pdf" data-testid="pdfcmp-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="pdfcmp-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="pdfcmp-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
