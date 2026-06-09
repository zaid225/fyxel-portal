// TXT → PDF (file_conversion.txt_to_pdf).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TxtToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function TxtToPdfPage({ category, tool }: TxtToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pages: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pages: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.\n\nUt enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.');
  const [fontSize, setFontSize] = useState('11');
  const [pageSize, setPageSize] = useState('a4');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'file_conversion.txt_to_pdf', toolSlug: slug, inputs: { text, font_size: Number(fontSize), page_size: pageSize } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, pages: typeof o.page_count === 'number' ? o.page_count : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="txt2pdf-text">{t('txt_to_pdf.text_label')}</Label>
            <Textarea id="txt2pdf-text" data-testid="txt2pdf-text" rows={12} value={text} onChange={(e) => setText(e.target.value)} className="resize-y font-mono text-sm" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="txt2pdf-size">{t('txt_to_pdf.font_size_label')}</Label><Input id="txt2pdf-size" data-testid="txt2pdf-size" type="number" min={8} max={24} value={fontSize} onChange={(e) => setFontSize(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="txt2pdf-page">{t('txt_to_pdf.page_size_label')}</Label>
              <Select value={pageSize} onValueChange={setPageSize}><SelectTrigger id="txt2pdf-page" data-testid="txt2pdf-page"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="a4">A4</SelectItem><SelectItem value="letter">US Letter</SelectItem></SelectContent></Select>
            </div>
          </div>
          <Button onClick={run} disabled={!text || state.status === 'running'} size="lg" className="gap-2" data-testid="txt2pdf-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="txt2pdf-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="text.pdf" data-testid="txt2pdf-download"><Download className="h-4 w-4" />{t('txt_to_pdf.download_cta')}</a></Button>
              <div className="flex gap-3 text-xs text-muted-foreground">
                {state.pages !== null ? <span data-testid="txt2pdf-pages">{t('txt_to_pdf.pages_chip', { n: state.pages })}</span> : null}
                {state.ms !== null ? <span data-testid="txt2pdf-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="txt2pdf-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
