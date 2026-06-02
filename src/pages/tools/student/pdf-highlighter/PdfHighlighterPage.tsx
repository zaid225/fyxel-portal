// PDF Highlighter & Annotator (student.pdf_highlighter).
//
// Upload a PDF, render each page to a canvas using pdfjs-dist, let the
// user paint highlight rectangles by click-and-drag, then export an
// annotated PDF using pdf-lib (both already in deps).
//
// Pure client-side, no upload, no API.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Highlighter, Download, Trash2, FileText } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Highlight {
  id: string;
  page: number; // 1-indexed
  // PDF-space coordinates (origin top-left for rendering, but we'll
  // convert to pdf-lib's bottom-left origin on export).
  x: number; y: number; w: number; h: number;
  color: string; // hex
}

const COLORS = [
  { name: 'yellow', hex: '#fde047' },
  { name: 'green', hex: '#86efac' },
  { name: 'pink', hex: '#f9a8d4' },
  { name: 'blue', hex: '#93c5fd' },
];

function makeId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `h_${Math.random().toString(36).slice(2, 10)}`;
}

export interface PdfHighlighterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfHighlighterPage({ category, tool }: PdfHighlighterPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

function Body() {
  const { t } = useTranslation('tools');
  const [fileBytes, setFileBytes] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState('document.pdf');
  const [pageCount, setPageCount] = useState(0);
  const [activePage, setActivePage] = useState(1);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [color, setColor] = useState(COLORS[0]!.hex);
  const [busy, setBusy] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number } | null>(null);

  // Render the active page whenever bytes / page change.
  useEffect(() => {
    if (!fileBytes) return;
    let cancelled = false;
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        (pdfjs as unknown as { GlobalWorkerOptions: { workerSrc: string } }).GlobalWorkerOptions.workerSrc = workerSrc;
        const doc = await pdfjs.getDocument({ data: fileBytes.slice(0) }).promise;
        if (cancelled) return;
        setPageCount(doc.numPages);
        const page = await doc.getPage(activePage);
        const viewport = page.getViewport({ scale: 1.5 });
        const canvas = canvasRef.current; if (!canvas) return;
        canvas.width = viewport.width; canvas.height = viewport.height;
        setPageSize({ w: viewport.width, h: viewport.height });
        const ctx = canvas.getContext('2d'); if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      } catch (e) {
        console.error(e); // eslint-disable-line no-console
        toast.error(t('pdf_highlighter.render_err', { defaultValue: 'Could not render PDF' }));
      }
    })();
    return () => { cancelled = true; };
  }, [fileBytes, activePage, t]);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const f = e.target.files?.[0]; if (!f) return;
    const buf = await f.arrayBuffer();
    setFileBytes(buf); setFileName(f.name); setActivePage(1); setHighlights([]);
  }

  function onMouseDown(e: React.MouseEvent<HTMLDivElement>): void {
    const overlay = overlayRef.current; if (!overlay) return;
    const rect = overlay.getBoundingClientRect();
    dragRef.current = { startX: e.clientX - rect.left, startY: e.clientY - rect.top };
  }
  function onMouseUp(e: React.MouseEvent<HTMLDivElement>): void {
    const drag = dragRef.current; if (!drag) return;
    const overlay = overlayRef.current; if (!overlay) return;
    const rect = overlay.getBoundingClientRect();
    const endX = e.clientX - rect.left; const endY = e.clientY - rect.top;
    const x = Math.min(drag.startX, endX); const y = Math.min(drag.startY, endY);
    const w = Math.abs(endX - drag.startX); const h = Math.abs(endY - drag.startY);
    if (w < 5 || h < 5) { dragRef.current = null; return; }
    setHighlights((arr) => [...arr, { id: makeId(), page: activePage, x, y, w, h, color }]);
    dragRef.current = null;
  }

  function clearPageHighlights(): void {
    setHighlights((arr) => arr.filter((h) => h.page !== activePage));
  }
  function clearAll(): void { setHighlights([]); }

  async function exportPdf(): Promise<void> {
    if (!fileBytes || !pageSize) return;
    setBusy(true);
    try {
      const { PDFDocument, rgb } = await import('pdf-lib');
      const doc = await PDFDocument.load(fileBytes.slice(0));
      for (const h of highlights) {
        const page = doc.getPage(h.page - 1);
        const pw = page.getWidth(); const ph = page.getHeight();
        const sx = pw / pageSize.w; const sy = ph / pageSize.h;
        // pdf-lib uses bottom-left origin
        const x = h.x * sx;
        const y = ph - (h.y + h.h) * sy;
        const w = h.w * sx; const hh = h.h * sy;
        const r = parseInt(h.color.slice(1, 3), 16) / 255;
        const g = parseInt(h.color.slice(3, 5), 16) / 255;
        const b = parseInt(h.color.slice(5, 7), 16) / 255;
        page.drawRectangle({ x, y, width: w, height: hh, color: rgb(r, g, b), opacity: 0.4 });
      }
      const bytes = await doc.save();
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fileName.replace(/\.pdf$/i, '') + '-highlighted.pdf'; a.click();
      URL.revokeObjectURL(url);
      toast.success(t('pdf_highlighter.export_ok', { defaultValue: 'Exported annotated PDF' }));
    } catch (e) {
      toast.error(t('pdf_highlighter.export_err', { defaultValue: 'Export failed' }));
      console.error(e); // eslint-disable-line no-console
    } finally { setBusy(false); }
  }

  const pageHighlights = highlights.filter((h) => h.page === activePage);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('pdf_highlighter.input_heading', { defaultValue: 'Open PDF' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="ph-file">{t('pdf_highlighter.file_label', { defaultValue: 'Choose a PDF file' })}</Label>
            <Input id="ph-file" data-testid="ph-file" type="file" accept="application/pdf" onChange={handleFile} />
          </div>

          {fileBytes ? (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" data-testid="ph-page">
                {t('pdf_highlighter.page_chip', { defaultValue: 'Page {p} / {total}' }).replace('{p}', String(activePage)).replace('{total}', String(pageCount))}
              </Badge>
              <Button variant="outline" size="sm" disabled={activePage <= 1} onClick={() => setActivePage((p) => Math.max(1, p - 1))} data-testid="ph-prev">←</Button>
              <Button variant="outline" size="sm" disabled={activePage >= pageCount} onClick={() => setActivePage((p) => Math.min(pageCount, p + 1))} data-testid="ph-next">→</Button>

              <div className="flex gap-1 ml-3">
                {COLORS.map((c) => (
                  <button key={c.hex} type="button"
                    onClick={() => setColor(c.hex)}
                    className={`h-6 w-6 rounded border-2 ${color === c.hex ? 'border-zinc-900 dark:border-zinc-100' : 'border-transparent'}`}
                    style={{ backgroundColor: c.hex }}
                    aria-label={`Color ${c.name}`}
                    data-testid={`ph-color-${c.name}`}
                  />
                ))}
              </div>

              <Button variant="outline" size="sm" onClick={clearPageHighlights} className="gap-1.5" data-testid="ph-clear-page">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pdf_highlighter.clear_page', { defaultValue: 'Clear page' })}
              </Button>
              <Button variant="outline" size="sm" onClick={clearAll} className="gap-1.5" data-testid="ph-clear-all">
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pdf_highlighter.clear_all', { defaultValue: 'Clear all' })}
              </Button>
              <Button onClick={exportPdf} disabled={busy || highlights.length === 0} data-testid="ph-export" className="gap-1.5">
                <Download className="h-4 w-4" aria-hidden="true" />
                {t('pdf_highlighter.export', { defaultValue: 'Export PDF' })}
              </Button>
              <Badge variant="secondary" data-testid="ph-count">
                <Highlighter className="h-3 w-3 mr-1" aria-hidden="true" />
                {highlights.length}
              </Badge>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('pdf_highlighter.view_heading', { defaultValue: 'Preview' })}</CardTitle>
        </CardHeader>
        <CardContent>
          {fileBytes ? (
            <div className="relative inline-block">
              <canvas ref={canvasRef} data-testid="ph-canvas" className="border rounded-md bg-white" />
              <div
                ref={overlayRef}
                onMouseDown={onMouseDown}
                onMouseUp={onMouseUp}
                style={{ position: 'absolute', inset: 0, cursor: 'crosshair' }}
                data-testid="ph-overlay"
              >
                {pageHighlights.map((h) => (
                  <div
                    key={h.id}
                    style={{
                      position: 'absolute',
                      left: h.x, top: h.y, width: h.w, height: h.h,
                      backgroundColor: h.color, opacity: 0.4, pointerEvents: 'none',
                    }}
                    data-testid={`ph-hl-${h.id}`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ph-empty">
              {t('pdf_highlighter.empty', { defaultValue: 'Upload a PDF to start annotating.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
