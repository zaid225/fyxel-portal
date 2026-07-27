// Handwriting to Text (OCR) (student.handwriting_ocr).
//
// In-browser OCR via Tesseract.js (lazy-loaded — the WASM + language model
// is ~5MB so we never pull it onto the initial bundle).
//
// Supports two input shapes:
//   • Images (PNG / JPG / WebP / etc.) — rendered as <img>, single Tesseract pass
//   • PDFs                              — each page rendered to a canvas via
//     pdfjs-dist; Tesseract is run per-page; results are concatenated with
//     page separators. Preview shows the active page with prev/next navigation.
//
// Pure client-side, no upload, no API.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanText, Copy, Download, ChevronLeft, ChevronRight, FileText, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const LANGS = [
  { code: 'eng', label: 'English' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'por', label: 'Portuguese' },
  { code: 'ita', label: 'Italian' },
  { code: 'hin', label: 'Hindi' },
  { code: 'ara', label: 'Arabic' },
  { code: 'chi_sim', label: 'Chinese (Simplified)' },
  { code: 'jpn', label: 'Japanese' },
];

type FileKind = 'image' | 'pdf';

function detectKind(file: File): FileKind | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) return 'pdf';
  return null;
}

export interface HandwritingOcrPageProps { category: PublicCategory; tool: PublicTool; }
export default function HandwritingOcrPage({ category, tool }: HandwritingOcrPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

function Body() {
  const { t } = useTranslation('tools');

  // Input state
  const [file, setFile] = useState<File | null>(null);
  const [fileKind, setFileKind] = useState<FileKind | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [pdfBytes, setPdfBytes] = useState<ArrayBuffer | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [activePage, setActivePage] = useState(1);

  // Knobs
  const [lang, setLang] = useState('eng');

  // Run state
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  /** When OCRing a PDF, shows "Page X / Y" alongside the percent. */
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  // PDF preview canvas
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  function resetResult(): void {
    setText('');
    setConfidence(null);
    setError(null);
    setProgress(0);
    setProgressLabel(null);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> { // lint-i18n-ignore
    const f = e.target.files?.[0];
    if (!f) return;
    const kind = detectKind(f);
    if (kind === null) {
      setError(t('handwriting_ocr.err_unsupported', { defaultValue: 'Unsupported file type. Pick an image or a PDF.' }));
      return;
    }
    // Size cap before arrayBuffer()/Tesseract — an unbounded upload can hang or
    // crash the tab mid-OCR with no feedback (50 MB is generous for a scan).
    const MAX_OCR_BYTES = 50 * 1024 * 1024;
    if (f.size > MAX_OCR_BYTES) {
      setError(t('handwriting_ocr.err_too_large', { defaultValue: 'File is too large. Maximum size is 50 MB.' }));
      return;
    }
    setFile(f);
    setFileKind(kind);
    resetResult();
    setActivePage(1);
    setPdfPageCount(0);
    setImageUrl(null);
    setPdfBytes(null);

    if (kind === 'image') {
      setImageUrl(URL.createObjectURL(f));
    } else {
      // Read once, keep the bytes in state — pdfjs.getDocument needs a fresh
      // Uint8Array on each call (it transfers ownership), so we slice() per render.
      const buf = await f.arrayBuffer();
      setPdfBytes(buf);
      try {
        const pdfjs = await import('pdfjs-dist');
        const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = workerSrc;
        const doc = await pdfjs.getDocument({ data: buf.slice(0) }).promise;
        setPdfPageCount(doc.numPages);
      } catch (err) {
        console.error(err); // eslint-disable-line no-console
        setError(t('handwriting_ocr.err_pdf_read', { defaultValue: 'Could not read PDF.' }));
      }
    }
  }

  // Render the active PDF page to the preview canvas whenever bytes / page change.
  useEffect(() => {
    if (fileKind !== 'pdf' || !pdfBytes || pdfPageCount === 0) return;
    let cancelled = false;
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = workerSrc;
        const doc = await pdfjs.getDocument({ data: pdfBytes.slice(0) }).promise;
        if (cancelled) return;
        const page = await doc.getPage(activePage);
        const viewport = page.getViewport({ scale: 1.3 });
        const canvas = previewCanvasRef.current;
        if (!canvas) return;
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (err) {
        console.error(err); // eslint-disable-line no-console
      }
    })();
    return () => { cancelled = true; };
  }, [fileKind, pdfBytes, pdfPageCount, activePage]);

  // ---------------------------------------------------------------------
  // OCR — branch on file kind
  // ---------------------------------------------------------------------
  async function recognize(): Promise<void> {
    if (!file) {
      setError(t('handwriting_ocr.err_no_file', { defaultValue: 'Pick an image or PDF first.' }));
      return;
    }
    setBusy(true);
    resetResult();
    try {
      const Tesseract = await import('tesseract.js');

      if (fileKind === 'image') {
        const result = await Tesseract.recognize(file, lang, {
          logger: (m: { status?: string; progress?: number }) => {
            if (typeof m.progress === 'number') setProgress(Math.round(m.progress * 100));
          },
        });
        setText(result.data.text);
        setConfidence(Math.round(result.data.confidence));
        toast.success(t('handwriting_ocr.ok', { defaultValue: 'OCR complete' }));
        return;
      }

      // PDF path — render each page to a canvas, OCR each, concatenate.
      if (!pdfBytes || pdfPageCount === 0) {
        setError(t('handwriting_ocr.err_pdf_read', { defaultValue: 'Could not read PDF.' }));
        return;
      }
      const pdfjs = await import('pdfjs-dist');
      const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = workerSrc;
      const doc = await pdfjs.getDocument({ data: pdfBytes.slice(0) }).promise;

      const parts: string[] = [];
      const confidences: number[] = [];

      for (let p = 1; p <= doc.numPages; p++) {
        setProgressLabel(
          t('handwriting_ocr.pdf_page_progress', {
            defaultValue: 'Page {p} / {total}',
            p, total: doc.numPages,
          }),
        );
        const page = await doc.getPage(p);
        // Higher scale → sharper input → better OCR. 2.0 is a balance against
        // memory: a 200-page PDF at 2.0 scale would blow the heap; we cap the
        // per-page scale and let very-long PDFs settle for lower quality.
        const scale = doc.numPages > 50 ? 1.3 : 2.0;
        const viewport = page.getViewport({ scale });

        const offscreen = document.createElement('canvas');
        offscreen.width = viewport.width;
        offscreen.height = viewport.height;
        const ctx = offscreen.getContext('2d');
        if (!ctx) throw new Error('canvas getContext failed');
        await page.render({ canvasContext: ctx, viewport, canvas: offscreen }).promise;

        const result = await Tesseract.recognize(offscreen, lang, {
          logger: (m: { status?: string; progress?: number }) => {
            if (typeof m.progress === 'number') {
              // Per-page progress contributes 1/numPages of the bar.
              const base = ((p - 1) / doc.numPages) * 100;
              const slice = m.progress * (100 / doc.numPages);
              setProgress(Math.round(base + slice));
            }
          },
        });
        parts.push(
          t('handwriting_ocr.pdf_page_marker', {
            defaultValue: '--- Page {p} ---',
            p,
          }) + '\n' + result.data.text.trim(),
        );
        confidences.push(result.data.confidence);
      }

      setText(parts.join('\n\n').trim());
      const avg = confidences.length > 0
        ? confidences.reduce((a, b) => a + b, 0) / confidences.length
        : 0;
      setConfidence(Math.round(avg));
      setProgress(100);
      setProgressLabel(null);
      toast.success(
        t('handwriting_ocr.ok_pdf', {
          defaultValue: 'OCR complete — {n} page(s)',
          n: doc.numPages,
        }),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(t('handwriting_ocr.err', { defaultValue: 'OCR failed' }));
    } finally {
      setBusy(false);
    }
  }

  async function copy(): Promise<void> {
    if (text.length === 0) return;
    try { await navigator.clipboard.writeText(text); toast.success(t('handwriting_ocr.copied', { defaultValue: 'Copied' })); }
    catch { toast.error(t('handwriting_ocr.copy_err', { defaultValue: 'Copy failed' })); }
  }

  function download(): void {
    if (text.length === 0) return;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'ocr-output.txt'; a.click();
    URL.revokeObjectURL(url);
  }

  const FileBadge = fileKind === 'pdf' ? FileText : ImageIcon;
  const fileBadgeLabel =
    fileKind === 'pdf'
      ? t('handwriting_ocr.kind_pdf', { defaultValue: 'PDF · {n} page(s)', n: pdfPageCount })
      : fileKind === 'image'
        ? t('handwriting_ocr.kind_image', { defaultValue: 'Image' })
        : '';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <ScanText className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('handwriting_ocr.input_heading', { defaultValue: 'Upload image or PDF' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ho-file">{t('handwriting_ocr.file_label', { defaultValue: 'Image or PDF file' })}</Label>
              <Input
                id="ho-file" data-testid="ho-file" type="file"
                accept="image/*,application/pdf,.pdf"
                onChange={handleFile}
              />
              {fileKind !== null ? (
                <Badge variant="secondary" data-testid="ho-kind" className="mt-1 gap-1">
                  <FileBadge className="h-3 w-3" aria-hidden="true" />
                  {fileBadgeLabel}
                </Badge>
              ) : null}
            </div>
            <div className="space-y-1">
              <Label htmlFor="ho-lang">{t('handwriting_ocr.lang_label', { defaultValue: 'Language' })}</Label>
              <Select value={lang} onValueChange={setLang}>
                <SelectTrigger id="ho-lang" data-testid="ho-lang"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LANGS.map((l) => <SelectItem key={l.code} value={l.code}>{l.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={recognize} disabled={busy || !file} data-testid="ho-run" className="gap-1.5">
              <ScanText className="h-4 w-4" aria-hidden="true" />
              {busy
                ? `${t('handwriting_ocr.running', { defaultValue: 'Running…' })} ${progress}%${progressLabel ? ` · ${progressLabel}` : ''}`
                : t('handwriting_ocr.run', { defaultValue: 'Extract text' })}
            </Button>
            {confidence !== null ? (
              <Badge variant="outline" data-testid="ho-confidence">
                {t('handwriting_ocr.confidence', { defaultValue: 'Confidence' })}: {confidence}%
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('handwriting_ocr.notice_v2', {
              defaultValue: 'Runs entirely in your browser. Images: single pass. PDFs: each page is rendered + OCRed in sequence. The first run downloads ~5 MB of language data.',
            })}
          </p>
          {error !== null ? <p className="text-xs text-rose-600 dark:text-rose-400" data-testid="ho-error">{error}</p> : null}
        </CardContent>
      </Card>

      {/* IMAGE preview */}
      {fileKind === 'image' && imageUrl !== null ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('handwriting_ocr.preview_heading', { defaultValue: 'Preview' })}</CardTitle>
          </CardHeader>
          <CardContent>
            <img src={imageUrl} alt="" className="max-h-72 rounded-md border" data-testid="ho-preview" />
          </CardContent>
        </Card>
      ) : null}

      {/* PDF preview */}
      {fileKind === 'pdf' && pdfBytes !== null && pdfPageCount > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center justify-between gap-3">
              <span>{t('handwriting_ocr.preview_heading_pdf', { defaultValue: 'PDF preview' })}</span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline" size="icon"
                  disabled={activePage <= 1}
                  onClick={() => setActivePage((p) => Math.max(1, p - 1))}
                  aria-label={t('handwriting_ocr.prev_page', { defaultValue: 'Previous page' })}
                  data-testid="ho-pdf-prev"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Badge variant="outline" data-testid="ho-pdf-page">
                  {t('handwriting_ocr.pdf_page_chip', {
                    defaultValue: 'Page {p} / {total}',
                    p: activePage, total: pdfPageCount,
                  })}
                </Badge>
                <Button
                  variant="outline" size="icon"
                  disabled={activePage >= pdfPageCount}
                  onClick={() => setActivePage((p) => Math.min(pdfPageCount, p + 1))}
                  aria-label={t('handwriting_ocr.next_page', { defaultValue: 'Next page' })}
                  data-testid="ho-pdf-next"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {/* Bound the canvas to the card: `max-w-full overflow-x-auto` on
                the wrapper + `block max-w-full h-auto` on the canvas itself
                shrinks the DISPLAYED size while keeping the RENDER resolution
                (canvas.width/height attrs) intact for crisp on-screen pixels. */}
            <div className="max-w-full overflow-x-auto rounded-md border bg-white p-2">
              <canvas
                ref={previewCanvasRef}
                data-testid="ho-pdf-canvas"
                className="block max-w-full h-auto"
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('handwriting_ocr.output_heading', { defaultValue: 'Extracted text' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {text.length > 0 ? (
            <>
              <Textarea
                data-testid="ho-text" rows={fileKind === 'pdf' ? 16 : 10} value={text}
                onChange={(e) => setText(e.target.value)}
                className="font-mono text-sm"
              />
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={copy} data-testid="ho-copy" className="gap-1.5">
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('handwriting_ocr.copy', { defaultValue: 'Copy' })}
                </Button>
                <Button variant="outline" size="sm" onClick={download} data-testid="ho-download" className="gap-1.5">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('handwriting_ocr.download', { defaultValue: 'Download .txt' })}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ho-empty">
              {t('handwriting_ocr.empty_v2', {
                defaultValue: 'Upload an image or PDF, then click Extract text to see results.',
              })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
