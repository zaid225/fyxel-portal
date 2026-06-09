// PDF OCR (pdf.ocr) — Tesseract.js in-browser OCR for scanned/image PDFs.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Tesseract supports many langs but each adds a ~5MB download.
// Start with the most common; users can request more in a follow-up.
const LANGS = ['eng', 'spa', 'fra', 'deu', 'por', 'ita', 'hin', 'rus'] as const;

export interface PdfOcrPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfOcrPage({ category, tool }: PdfOcrPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S {
  status: 'idle' | 'running' | 'success' | 'error';
  text: string | null; pageCount: number | null; wordCount: number | null; confidence: number | null;
  ec: string | null; em: string | null; ms: number | null;
}
const I: S = { status: 'idle', text: null, pageCount: null, wordCount: null, confidence: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [lang, setLang] = useState<typeof LANGS[number]>('eng');
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!pdf) return;
    setState({ ...I, status: 'running' });
    const r = await pdfRunner.run({ toolId: 'pdf.ocr', toolSlug: slug, inputs: { pdf, lang } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        text: typeof o.text === 'string' ? o.text : null,
        pageCount: typeof o.page_count === 'number' ? o.page_count : null,
        wordCount: typeof o.word_count === 'number' ? o.word_count : null,
        confidence: typeof o.avg_confidence === 'number' ? o.avg_confidence : null,
        ec: null, em: null, ms: r.durationMs,
      });
    } else {
      setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
    }
  }

  async function copy() {
    if (!state.text) return;
    try { await navigator.clipboard.writeText(state.text); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pdf-ocr-pdf" label={t('pdf_ocr.pdf_label')} />
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="pdf-ocr-lang">{t('pdf_ocr.lang_label')}</Label>
            <Select value={lang} onValueChange={(v) => setLang(v as typeof LANGS[number])}>
              <SelectTrigger id="pdf-ocr-lang" data-testid="pdf-ocr-lang"><SelectValue /></SelectTrigger>
              <SelectContent>
                {LANGS.map((l) => (<SelectItem key={l} value={l}>{t(`pdf_ocr.lang_options.${l}`)}</SelectItem>))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('pdf_ocr.lang_help')}</p>
          </div>
          <p className="text-xs text-muted-foreground">{t('pdf_ocr.help')}</p>
          <Button onClick={run} disabled={!pdf || state.status === 'running'} size="lg" className="gap-2" data-testid="pdf-ocr-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('pdf_ocr.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="pdf-ocr-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.text !== null ? (
            <>
              <pre data-testid="pdf-ocr-output" className="max-h-96 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-sm">{state.text}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={copy} data-testid="pdf-ocr-copy" className="gap-2">
                  <Copy className="h-4 w-4" />{t('shell.copy_output')}
                </Button>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                  {state.pageCount !== null ? <span data-testid="pdf-ocr-pages">{t('pdf_ocr.pages_chip', { n: state.pageCount })}</span> : null}
                  {state.wordCount !== null ? <span data-testid="pdf-ocr-words">{t('pdf_ocr.words_chip', { n: state.wordCount })}</span> : null}
                  {state.confidence !== null ? <span data-testid="pdf-ocr-confidence">{t('pdf_ocr.confidence_chip', { n: state.confidence })}</span> : null}
                  {state.ms !== null ? <span data-testid="pdf-ocr-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="pdf-ocr-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
