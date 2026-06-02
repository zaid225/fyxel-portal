// HTML → PDF (file_conversion.html_to_pdf).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SAMPLE = `<h1>Invoice</h1>
<p>Date: 2026-06-01</p>
<table border="1" cellpadding="6" style="border-collapse:collapse">
  <tr><th>Item</th><th>Qty</th><th>Price</th></tr>
  <tr><td>Widget</td><td>3</td><td>$45</td></tr>
  <tr><td>Sprocket</td><td>1</td><td>$15</td></tr>
</table>
<p style="font-weight:bold">Total: $60</p>`;

export interface HtmlToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function HtmlToPdfPage({ category, tool }: HtmlToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; pages: number | null; bytes: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, pages: null, bytes: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [html, setHtml] = useState(SAMPLE);
  const [pageSize, setPageSize] = useState('a4');
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!html) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'file_conversion.html_to_pdf', toolSlug: slug, inputs: { html, page_size: pageSize } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        pages: typeof o.page_count === 'number' ? o.page_count : null,
        bytes: typeof o.byte_size === 'number' ? o.byte_size : null,
        ec: null, em: null, ms: r.durationMs,
      });
    } else {
      setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
    }
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="h2p-html">{t('html_to_pdf.html_label')}</Label>
            <Textarea id="h2p-html" data-testid="h2p-html" rows={12} value={html} onChange={(e) => setHtml(e.target.value)}
              placeholder={t('html_to_pdf.html_placeholder')} className="resize-y font-mono text-sm" spellCheck={false} />
            <p className="text-xs text-muted-foreground">{t('html_to_pdf.html_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="h2p-size">{t('html_to_pdf.size_label')}</Label>
            <Select value={pageSize} onValueChange={setPageSize}>
              <SelectTrigger id="h2p-size" data-testid="h2p-size"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="a4">{t('html_to_pdf.size_options.a4')}</SelectItem>
                <SelectItem value="letter">{t('html_to_pdf.size_options.letter')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button onClick={run} disabled={!html || state.status === 'running'} size="lg" className="gap-2" data-testid="h2p-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="h2p-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <iframe data-testid="h2p-preview" src={state.dataUrl} className="h-96 w-full rounded-md border" title="PDF preview" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2" data-testid="h2p-download">
                  <a href={state.dataUrl} download="document.pdf"><Download className="h-4 w-4" />{t('html_to_pdf.download_cta')}</a>
                </Button>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {state.pages !== null ? <span data-testid="h2p-pages">{t('html_to_pdf.pages_chip', { n: state.pages })}</span> : null}
                  {state.bytes !== null ? <span data-testid="h2p-bytes">{t('html_to_pdf.bytes_chip', { n: Math.round(state.bytes / 1024) })}</span> : null}
                  {state.ms !== null ? <span data-testid="h2p-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="h2p-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
