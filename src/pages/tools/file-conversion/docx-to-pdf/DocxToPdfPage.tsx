// DOCX → PDF (file_conversion.docx_to_pdf).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play, Upload } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface DocxToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function DocxToPdfPage({ category, tool }: DocxToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S {
  status: 'idle' | 'running' | 'success' | 'error';
  dataUrl: string | null; pages: number | null; bytes: number | null;
  warnings: string[]; warningCount: number | null;
  ec: string | null; em: string | null; ms: number | null;
}
const I: S = { status: 'idle', dataUrl: null, pages: null, bytes: null, warnings: [], warningCount: null, ec: null, em: null, ms: null };

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [docx, setDocx] = useState('');
  const [fileName, setFileName] = useState('');
  const [pageSize, setPageSize] = useState('a4');
  const [state, setState] = useState<S>(I);

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await fileToDataUrl(file);
      setDocx(url);
      setFileName(file.name);
      setState(I);
    } catch (err) {
      setState({ ...I, status: 'error', ec: 'VALIDATION_FAILED', em: err instanceof Error ? err.message : String(err) });
    }
  }

  async function run() {
    if (!docx) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'file_conversion.docx_to_pdf', toolSlug: slug, inputs: { docx, page_size: pageSize } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        pages: typeof o.page_count === 'number' ? o.page_count : null,
        bytes: typeof o.byte_size === 'number' ? o.byte_size : null,
        warnings: Array.isArray(o.mammoth_warnings) ? (o.mammoth_warnings as string[]) : [],
        warningCount: typeof o.warning_count === 'number' ? o.warning_count : null,
        ec: null, em: null, ms: r.durationMs,
      });
    } else {
      setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
    }
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const outName = fileName ? fileName.replace(/\.docx$/i, '.pdf') : 'document.pdf';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="d2p-file">{t('docx_to_pdf.file_label')}</Label>
            <div className="flex items-center gap-3">
              <Input id="d2p-file" data-testid="d2p-file" type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={onFileChange} />
              {fileName ? <span className="truncate text-sm text-muted-foreground" data-testid="d2p-filename">{fileName}</span> : null}
            </div>
            <p className="text-xs text-muted-foreground">{t('docx_to_pdf.file_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="d2p-size">{t('docx_to_pdf.size_label')}</Label>
            <Select value={pageSize} onValueChange={setPageSize}>
              <SelectTrigger id="d2p-size" data-testid="d2p-size"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="a4">{t('docx_to_pdf.size_options.a4')}</SelectItem>
                <SelectItem value="letter">{t('docx_to_pdf.size_options.letter')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={run} disabled={!docx || state.status === 'running'} size="lg" className="gap-2" data-testid="d2p-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="d2p-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.warnings.length > 0 ? (
        <Alert data-testid="d2p-warnings">
          <AlertTitle>{t('docx_to_pdf.warnings_title', { count: state.warnings.length })}</AlertTitle>
          <AlertDescription>
            <ul className="ml-4 list-disc space-y-1 text-xs">
              {state.warnings.slice(0, 10).map((w, i) => (<li key={i}>{w}</li>))}
              {state.warnings.length > 10 ? <li className="text-muted-foreground">{t('docx_to_pdf.warnings_more', { n: state.warnings.length - 10 })}</li> : null}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <iframe data-testid="d2p-preview" src={state.dataUrl} className="h-96 w-full rounded-md border" title="PDF preview" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2" data-testid="d2p-download">
                  <a href={state.dataUrl} download={outName}><Download className="h-4 w-4" />{t('docx_to_pdf.download_cta')}</a>
                </Button>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {state.pages !== null ? <span data-testid="d2p-pages">{t('docx_to_pdf.pages_chip', { n: state.pages })}</span> : null}
                  {state.bytes !== null ? <span data-testid="d2p-bytes">{t('docx_to_pdf.bytes_chip', { n: Math.round(state.bytes / 1024) })}</span> : null}
                  {state.ms !== null ? <span data-testid="d2p-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="d2p-placeholder">
              {state.status === 'idle' && !docx ? (
                <span className="inline-flex items-center gap-1"><Upload className="h-3.5 w-3.5" />{t('docx_to_pdf.idle_placeholder')}</span>
              ) : t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
