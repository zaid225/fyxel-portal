// PDF Highlighter & Annotator (student.pdf_highlighter).
//
// Upload a PDF, then add three kinds of annotations:
//
//   1. Highlight  — drag a rectangle; rendered as a translucent fill
//   2. Text       — click anywhere; type in an inline editor
//   3. Signature  — draw once in a signature pad, then click pages to place
//                   the saved signature as a transparent PNG overlay.
//
// Each annotation can be removed individually. Export bakes everything into
// the PDF via pdf-lib (drawRectangle / drawText / drawImage).
//
// Pure client-side, no upload, no API.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Highlighter, Type, PenTool, Download, Trash2, FileText, X, Check,
} from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ─────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────

type Mode = 'highlight' | 'text' | 'signature';

interface BaseAnnot {
  id: string;
  page: number;
  /** All coords are in CANVAS-PIXEL space (matches pdfjs viewport at scale 1.5). */
  x: number; y: number; w: number; h: number;
}
interface HighlightAnnot extends BaseAnnot { kind: 'highlight'; color: string; }
interface TextAnnot extends BaseAnnot {
  kind: 'text';
  text: string;
  color: string;
  /** Pixel size in canvas-pixel space. pdf-lib font size is scaled at export. */
  fontSize: number;
}
interface SignatureAnnot extends BaseAnnot {
  kind: 'signature';
  /** PNG data URL captured from the signature pad. */
  dataUrl: string;
}
type Annotation = HighlightAnnot | TextAnnot | SignatureAnnot;

const HIGHLIGHT_COLORS = [
  { name: 'yellow', hex: '#fde047' },
  { name: 'orange', hex: '#fdba74' },
  { name: 'green', hex: '#86efac' },
  { name: 'teal', hex: '#5eead4' },
  { name: 'blue', hex: '#93c5fd' },
  { name: 'purple', hex: '#c4b5fd' },
  { name: 'pink', hex: '#f9a8d4' },
  { name: 'red', hex: '#fca5a5' },
];
const TEXT_COLORS = [
  { name: 'black', hex: '#0f172a' },
  { name: 'darkgray', hex: '#475569' },
  { name: 'red', hex: '#dc2626' },
  { name: 'orange', hex: '#ea580c' },
  { name: 'green', hex: '#15803d' },
  { name: 'blue', hex: '#2563eb' },
  { name: 'purple', hex: '#7c3aed' },
  { name: 'white', hex: '#ffffff' },
];
const FONT_SIZES = [
  { label: 'S', px: 18 },
  { label: 'M', px: 28 },
  { label: 'L', px: 42 },
];
/** Default signature placement size (canvas px). User can adjust via the resize handle below. */
const SIGNATURE_DEFAULT_W = 280;
const SIGNATURE_DEFAULT_H = 100;

function makeId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } };
  if (g.crypto?.randomUUID) return g.crypto.randomUUID();
  return `a_${Math.random().toString(36).slice(2, 10)}`;
}

// ─────────────────────────────────────────────────────────────────────────
// Page shell
// ─────────────────────────────────────────────────────────────────────────

export interface PdfHighlighterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfHighlighterPage({ category, tool }: PdfHighlighterPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

// ─────────────────────────────────────────────────────────────────────────
// Body
// ─────────────────────────────────────────────────────────────────────────

function Body() {
  const { t } = useTranslation('tools');

  // PDF state
  const [fileBytes, setFileBytes] = useState<ArrayBuffer | null>(null);
  const [fileName, setFileName] = useState('document.pdf');
  const [pageCount, setPageCount] = useState(0);
  const [activePage, setActivePage] = useState(1);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);

  // Tool state
  const [mode, setMode] = useState<Mode>('highlight');
  const [highlightColor, setHighlightColor] = useState(HIGHLIGHT_COLORS[0]!.hex);
  const [textColor, setTextColor] = useState(TEXT_COLORS[0]!.hex);
  const [fontSize, setFontSize] = useState(FONT_SIZES[1]!.px); // M default
  /** Saved signature PNG data URL — `null` until the user draws + saves one. */
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);

  // Annotations
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  /** When non-null, the textarea editor is open for this annotation id. */
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editingTextDraft, setEditingTextDraft] = useState('');

  const [busy, setBusy] = useState(false);

  // Canvas + overlay refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  /** Start point of the in-flight drag (canvas-px). null when not dragging. */
  const dragRef = useRef<{ startX: number; startY: number; pointerId: number } | null>(null);
  /** Live drag rectangle (canvas-px) — drives the ghost preview during a highlight drag.
   *  State (not ref) so the overlay re-renders every pointermove. */
  const [liveRect, setLiveRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  // ─────────────────────────────────────────────────────────────────
  // PDF render (active page) — same shape as before
  // ─────────────────────────────────────────────────────────────────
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

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> { // lint-i18n-ignore
    const f = e.target.files?.[0]; if (!f) return;
    const buf = await f.arrayBuffer();
    setFileBytes(buf); setFileName(f.name); setActivePage(1); setAnnotations([]);
    setEditingTextId(null);
  }

  // ─────────────────────────────────────────────────────────────────
  // Coord conversion (display px → canvas px)
  // ─────────────────────────────────────────────────────────────────
  function displayToCanvas(clientX: number, clientY: number): { x: number; y: number } | null {
    const canvas = canvasRef.current; const overlay = overlayRef.current;
    if (!canvas || !overlay) return null;
    const rect = overlay.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const xRatio = canvas.width / rect.width;
    const yRatio = canvas.height / rect.height;
    return { x: (clientX - rect.left) * xRatio, y: (clientY - rect.top) * yRatio };
  }

  // ─────────────────────────────────────────────────────────────────
  // Pointer handlers — branch on active mode. Pointer events (not mouse)
  // so a single code path covers mouse + touch + pen, AND we can use
  // `setPointerCapture` so the drag survives the cursor leaving the
  // overlay bounds. This fixes the prior "highlight drag dies when I
  // cross the card edge" bug.
  // ─────────────────────────────────────────────────────────────────

  /** Clamp a rect into the canvas pixel bounds so we never persist
   *  off-page annotations. Used by both text/signature drop AND highlight commit. */
  function clampToCanvas(x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
    if (!pageSize) return null;
    const cw = pageSize.w; const ch = pageSize.h;
    let nx = Math.max(0, Math.min(x, cw));
    let ny = Math.max(0, Math.min(y, ch));
    let nw = Math.max(1, Math.min(w, cw - nx));
    let nh = Math.max(1, Math.min(h, ch - ny));
    // Shift back inward if the right/bottom edge would overflow (for fixed-size
    // drops like signature/text where we don't want to shrink).
    if (nx + nw > cw) nx = Math.max(0, cw - nw);
    if (ny + nh > ch) ny = Math.max(0, ch - nh);
    return { x: nx, y: ny, w: nw, h: nh };
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>): void {
    if (mode !== 'highlight') return;
    const p = displayToCanvas(e.clientX, e.clientY); if (!p) return;
    // Capture so we keep getting pointermove/up even if the cursor leaves
    // the overlay (key for the live ghost preview during a wide drag).
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* unsupported on jsdom */ }
    dragRef.current = { startX: p.x, startY: p.y, pointerId: e.pointerId };
    setLiveRect({ x: p.x, y: p.y, w: 0, h: 0 });
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>): void {
    const drag = dragRef.current;
    if (!drag || mode !== 'highlight') return;
    const cur = displayToCanvas(e.clientX, e.clientY); if (!cur) return;
    setLiveRect({
      x: Math.min(drag.startX, cur.x),
      y: Math.min(drag.startY, cur.y),
      w: Math.abs(cur.x - drag.startX),
      h: Math.abs(cur.y - drag.startY),
    });
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>): void {
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* swallow */ }

    if (mode === 'highlight') {
      const drag = dragRef.current; if (!drag) return;
      const end = displayToCanvas(e.clientX, e.clientY);
      const finalRect = end ? {
        x: Math.min(drag.startX, end.x),
        y: Math.min(drag.startY, end.y),
        w: Math.abs(end.x - drag.startX),
        h: Math.abs(end.y - drag.startY),
      } : liveRect;
      dragRef.current = null;
      setLiveRect(null);
      if (!finalRect || finalRect.w < 8 || finalRect.h < 8) return;
      const clamped = clampToCanvas(finalRect.x, finalRect.y, finalRect.w, finalRect.h);
      if (!clamped) return;
      setAnnotations((arr) => [
        ...arr,
        { id: makeId(), kind: 'highlight', page: activePage, ...clamped, color: highlightColor },
      ]);
      return;
    }
    if (mode === 'text') {
      const p = displayToCanvas(e.clientX, e.clientY); if (!p) return;
      const newId = makeId();
      const w = 240; const h = Math.max(40, fontSize * 1.5);
      const clamped = clampToCanvas(p.x, p.y, w, h); if (!clamped) return;
      setAnnotations((arr) => [
        ...arr,
        { id: newId, kind: 'text', page: activePage, ...clamped, text: '', color: textColor, fontSize },
      ]);
      setEditingTextId(newId);
      setEditingTextDraft('');
      return;
    }
    if (mode === 'signature') {
      if (!signatureDataUrl) {
        toast.info(t('pdf_highlighter.signature_required', { defaultValue: 'Draw + save a signature first.' }));
        return;
      }
      const p = displayToCanvas(e.clientX, e.clientY); if (!p) return;
      // Drop with center-ish offset so the placed signature isn't anchored at the click point.
      const w = SIGNATURE_DEFAULT_W; const h = SIGNATURE_DEFAULT_H;
      const clamped = clampToCanvas(p.x - w / 2, p.y - h / 2, w, h); if (!clamped) return;
      setAnnotations((arr) => [
        ...arr,
        { id: makeId(), kind: 'signature', page: activePage, ...clamped, dataUrl: signatureDataUrl },
      ]);
      return;
    }
  }

  function onPointerCancel(): void {
    dragRef.current = null;
    setLiveRect(null);
  }

  // ─────────────────────────────────────────────────────────────────
  // Annotation management
  // ─────────────────────────────────────────────────────────────────
  function removeAnnotation(id: string): void {
    setAnnotations((arr) => arr.filter((a) => a.id !== id));
    if (editingTextId === id) { setEditingTextId(null); setEditingTextDraft(''); }
  }
  function clearPage(): void {
    setAnnotations((arr) => arr.filter((a) => a.page !== activePage));
    setEditingTextId(null);
  }
  function clearAll(): void { setAnnotations([]); setEditingTextId(null); }

  function commitTextDraft(): void {
    if (editingTextId === null) return;
    const trimmed = editingTextDraft.trim();
    if (trimmed.length === 0) {
      // Empty text → drop the annotation entirely
      removeAnnotation(editingTextId);
      return;
    }
    setAnnotations((arr) =>
      arr.map((a) =>
        a.id === editingTextId && a.kind === 'text' ? { ...a, text: trimmed } : a,
      ),
    );
    setEditingTextId(null);
    setEditingTextDraft('');
  }

  // ─────────────────────────────────────────────────────────────────
  // Export — bake every annotation into the PDF
  // ─────────────────────────────────────────────────────────────────
  async function exportPdf(): Promise<void> {
    if (!fileBytes || !pageSize) return;
    if (editingTextId !== null) commitTextDraft(); // flush in-flight edit
    setBusy(true);
    try {
      const { PDFDocument, rgb, StandardFonts } = await import('pdf-lib');
      const doc = await PDFDocument.load(fileBytes.slice(0));
      const helvetica = await doc.embedFont(StandardFonts.Helvetica);

      // Cache embedded signature PNGs by dataUrl — embedPng is async + a
      // typical user re-uses the same signature on many pages.
      const sigCache = new Map<string, Awaited<ReturnType<typeof doc.embedPng>>>();

      for (const a of annotations) {
        const page = doc.getPage(a.page - 1);
        const pw = page.getWidth(); const ph = page.getHeight();
        const sx = pw / pageSize.w; const sy = ph / pageSize.h;

        // canvas → pdf-lib coord conversion (pdf-lib uses bottom-left origin)
        const x = a.x * sx;
        const w = a.w * sx; const hh = a.h * sy;
        const yTop = ph - a.y * sy;       // top edge in pdf-lib space
        const yBottom = ph - (a.y + a.h) * sy; // bottom-left for drawRectangle

        if (a.kind === 'highlight') {
          const [r, g, b] = hexToRgb(a.color);
          page.drawRectangle({
            x, y: yBottom, width: w, height: hh,
            color: rgb(r, g, b), opacity: 0.4,
          });
          continue;
        }
        if (a.kind === 'text') {
          const [r, g, b] = hexToRgb(a.color);
          // Canvas fontSize is in canvas px; scale by sy to PDF-pt.
          const pdfFontSize = Math.max(6, a.fontSize * sy);
          // pdf-lib drawText's `y` is the BASELINE; we want the text to sit
          // visually near where the user dropped the box, so use yTop - lineAscent.
          // ~0.8 of font size approximates ascent for Helvetica.
          const baselineY = yTop - pdfFontSize * 0.8;
          // Wrap on explicit line breaks; pdf-lib doesn't auto-wrap.
          const lines = a.text.split(/\r?\n/);
          let lineY = baselineY;
          for (const line of lines) {
            page.drawText(line, {
              x, y: lineY, size: pdfFontSize, font: helvetica,
              color: rgb(r, g, b),
            });
            lineY -= pdfFontSize * 1.2;
          }
          continue;
        }
        // signature
        const cached = sigCache.get(a.dataUrl);
        const png = cached ?? await doc.embedPng(a.dataUrl);
        if (!cached) sigCache.set(a.dataUrl, png);
        page.drawImage(png, { x, y: yBottom, width: w, height: hh });
      }

      const bytes = await doc.save();
      const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName.replace(/\.pdf$/i, '') + '-annotated.pdf'; a.click();
      URL.revokeObjectURL(url);
      toast.success(t('pdf_highlighter.export_ok', { defaultValue: 'Exported annotated PDF' }));
    } catch (e) {
      toast.error(t('pdf_highlighter.export_err', { defaultValue: 'Export failed' }));
      console.error(e); // eslint-disable-line no-console
    } finally { setBusy(false); }
  }

  // Per-page filtered annotations for overlay rendering
  const pageAnnotations = annotations.filter((a) => a.page === activePage);
  const totalCount = annotations.length;

  // Cursor hint per mode
  const overlayCursor = mode === 'highlight' ? 'crosshair' : mode === 'text' ? 'text' : signatureDataUrl ? 'copy' : 'not-allowed';

  // ─────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────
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
            <>
              {/* Tool-mode selector */}
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t pt-3" data-testid="ph-tool-selector">
                <ModeButton current={mode} value="highlight" onClick={setMode} icon={<Highlighter className="h-3.5 w-3.5" aria-hidden="true" />} label={t('pdf_highlighter.mode_highlight', { defaultValue: 'Highlight' })} />
                <ModeButton current={mode} value="text" onClick={setMode} icon={<Type className="h-3.5 w-3.5" aria-hidden="true" />} label={t('pdf_highlighter.mode_text', { defaultValue: 'Text' })} />
                <ModeButton current={mode} value="signature" onClick={setMode} icon={<PenTool className="h-3.5 w-3.5" aria-hidden="true" />} label={t('pdf_highlighter.mode_signature', { defaultValue: 'Signature' })} />
              </div>

              {/* Mode-specific controls */}
              {mode === 'highlight' ? (
                <div className="flex flex-wrap items-center gap-2" data-testid="ph-highlight-controls">
                  <span className="text-xs text-muted-foreground">
                    {t('pdf_highlighter.color_label', { defaultValue: 'Color' })}:
                  </span>
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button key={c.hex} type="button"
                      onClick={() => setHighlightColor(c.hex)}
                      className={`h-7 w-7 rounded border-2 transition-transform hover:scale-110 ${highlightColor === c.hex ? 'border-zinc-900 dark:border-zinc-100 ring-2 ring-offset-1 ring-zinc-400' : 'border-transparent'}`}
                      style={{ backgroundColor: c.hex }}
                      aria-label={`Color ${c.name}`}
                      data-testid={`ph-color-${c.name}`}
                      title={c.name}
                    />
                  ))}
                  <ColorPicker
                    value={highlightColor}
                    onChange={setHighlightColor}
                    testId="ph-color-custom"
                    aria={t('pdf_highlighter.custom_color_aria', { defaultValue: 'Custom color' })}
                  />
                </div>
              ) : null}

              {mode === 'text' ? (
                <div className="flex flex-wrap items-center gap-3" data-testid="ph-text-controls">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {t('pdf_highlighter.color_label', { defaultValue: 'Color' })}:
                    </span>
                    {TEXT_COLORS.map((c) => (
                      <button key={c.hex} type="button"
                        onClick={() => setTextColor(c.hex)}
                        className={`h-7 w-7 rounded-full border-2 transition-transform hover:scale-110 ${textColor === c.hex ? 'border-zinc-900 dark:border-zinc-100 ring-2 ring-offset-1 ring-zinc-400' : 'border-zinc-300 dark:border-zinc-600'}`}
                        style={{ backgroundColor: c.hex }}
                        aria-label={`Text color ${c.name}`}
                        data-testid={`ph-text-color-${c.name}`}
                        title={c.name}
                      />
                    ))}
                    <ColorPicker
                      value={textColor}
                      onChange={setTextColor}
                      testId="ph-text-color-custom"
                      aria={t('pdf_highlighter.custom_color_aria', { defaultValue: 'Custom color' })}
                      shape="circle"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      {t('pdf_highlighter.font_size_label', { defaultValue: 'Size' })}:
                    </span>
                    {FONT_SIZES.map((s) => (
                      <Button key={s.px} type="button" variant={fontSize === s.px ? 'default' : 'outline'} size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setFontSize(s.px)}
                        data-testid={`ph-font-${s.label.toLowerCase()}`}
                      >{s.label}</Button>
                    ))}
                  </div>
                </div>
              ) : null}

              {mode === 'signature' ? (
                <SignaturePad
                  saved={signatureDataUrl}
                  onSave={setSignatureDataUrl}
                  onClear={() => setSignatureDataUrl(null)}
                  t={t}
                />
              ) : null}

              {/* Page nav + global actions */}
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t">
                <Badge variant="outline" data-testid="ph-page">
                  {t('pdf_highlighter.page_chip', { defaultValue: 'Page {p} / {total}' }).replace('{p}', String(activePage)).replace('{total}', String(pageCount))}
                </Badge>
                <Button variant="outline" size="sm" disabled={activePage <= 1} onClick={() => setActivePage((p) => Math.max(1, p - 1))} data-testid="ph-prev">←</Button>
                <Button variant="outline" size="sm" disabled={activePage >= pageCount} onClick={() => setActivePage((p) => Math.min(pageCount, p + 1))} data-testid="ph-next">→</Button>

                <Button variant="outline" size="sm" onClick={clearPage} className="gap-1.5" data-testid="ph-clear-page">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('pdf_highlighter.clear_page', { defaultValue: 'Clear page' })}
                </Button>
                <Button variant="outline" size="sm" onClick={clearAll} className="gap-1.5" data-testid="ph-clear-all">
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('pdf_highlighter.clear_all', { defaultValue: 'Clear all' })}
                </Button>
                <Button onClick={exportPdf} disabled={busy || totalCount === 0} data-testid="ph-export" className="gap-1.5">
                  <Download className="h-4 w-4" aria-hidden="true" />
                  {t('pdf_highlighter.export', { defaultValue: 'Export PDF' })}
                </Button>
                <Badge variant="secondary" data-testid="ph-count">
                  <Highlighter className="h-3 w-3 mr-1" aria-hidden="true" />
                  {totalCount}
                </Badge>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('pdf_highlighter.view_heading', { defaultValue: 'Preview' })}</CardTitle>
        </CardHeader>
        <CardContent>
          {fileBytes ? (
            <div className="max-w-full overflow-x-auto rounded-md">
              <div className="relative inline-block">
                <canvas
                  ref={canvasRef}
                  data-testid="ph-canvas"
                  className="block max-w-full h-auto border rounded-md bg-white"
                />
                <div
                  ref={overlayRef}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerCancel}
                  // touch-action: none stops mobile from hijacking the gesture
                  // for scroll while a highlight drag is in progress.
                  style={{ position: 'absolute', inset: 0, cursor: overlayCursor, touchAction: 'none' }}
                  data-testid="ph-overlay"
                >
                  {/* Live drag ghost — shown while a highlight is being drawn.
                      Dashed outline + translucent fill so the user can see
                      exactly which region they're about to mark, even while
                      still dragging. */}
                  {liveRect !== null && pageSize ? (
                    <div
                      data-testid="ph-live-rect"
                      aria-hidden="true"
                      style={{
                        position: 'absolute',
                        left: `${(liveRect.x / pageSize.w) * 100}%`,
                        top: `${(liveRect.y / pageSize.h) * 100}%`,
                        width: `${(liveRect.w / pageSize.w) * 100}%`,
                        height: `${(liveRect.h / pageSize.h) * 100}%`,
                        backgroundColor: highlightColor,
                        opacity: 0.35,
                        border: '1.5px dashed rgba(15,23,42,0.7)',
                        boxShadow: '0 0 0 1px rgba(255,255,255,0.6) inset',
                        pointerEvents: 'none',
                        transition: 'none',
                      }}
                    />
                  ) : null}
                  {pageAnnotations.map((a) => {
                    const cw = pageSize?.w ?? 1;
                    const ch = pageSize?.h ?? 1;
                    const styleBase: React.CSSProperties = {
                      position: 'absolute',
                      left: `${(a.x / cw) * 100}%`,
                      top: `${(a.y / ch) * 100}%`,
                      width: `${(a.w / cw) * 100}%`,
                      height: `${(a.h / ch) * 100}%`,
                    };
                    const isEditingThis = a.kind === 'text' && editingTextId === a.id;
                    return (
                      <div key={a.id} style={styleBase} data-testid={`ph-annot-${a.id}`} className="group">
                        {a.kind === 'highlight' ? (
                          <div
                            data-testid={`ph-hl-${a.id}`}
                            style={{ width: '100%', height: '100%', backgroundColor: a.color, opacity: 0.4, pointerEvents: 'none' }}
                          />
                        ) : a.kind === 'text' ? (
                          isEditingThis ? (
                            <div className="relative" style={{ width: '100%', height: '100%' }}>
                              <Textarea
                                autoFocus
                                value={editingTextDraft}
                                onChange={(e) => setEditingTextDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                    e.preventDefault();
                                    commitTextDraft();
                                  }
                                  if (e.key === 'Escape') { setEditingTextId(null); setEditingTextDraft(''); }
                                }}
                                onBlur={commitTextDraft}
                                // Block pointer-event bubbling so the overlay
                                // doesn't capture the pointer while the user
                                // is typing / clicking inside the editor.
                                onPointerDown={(e) => e.stopPropagation()}
                                onPointerUp={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  width: '100%', height: '100%',
                                  fontSize: `${(a.fontSize / ch) * 100}%`,
                                  color: a.color,
                                  background: 'rgba(255,255,255,0.95)',
                                  border: '1px dashed #64748b',
                                  padding: '2px 4px',
                                  resize: 'none',
                                  outline: 'none',
                                }}
                                data-testid={`ph-text-editor-${a.id}`}
                              />
                            </div>
                          ) : (
                            <div
                              // stopPropagation on pointerdown so the overlay
                              // can't setPointerCapture and steal the click.
                              onPointerDown={(e) => e.stopPropagation()}
                              onPointerUp={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditingTextId(a.id);
                                setEditingTextDraft(a.text);
                              }}
                              style={{
                                width: '100%', height: '100%',
                                fontSize: `${(a.fontSize / ch) * 100}%`,
                                color: a.color,
                                lineHeight: 1.2,
                                cursor: 'text',
                                background: 'transparent',
                                padding: '2px 4px',
                                whiteSpace: 'pre-wrap',
                                pointerEvents: 'auto',
                              }}
                              data-testid={`ph-text-view-${a.id}`}
                            >
                              {a.text}
                            </div>
                          )
                        ) : (
                          // signature
                          <img
                            src={a.dataUrl}
                            alt=""
                            style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }}
                            data-testid={`ph-sig-${a.id}`}
                          />
                        )}
                        {/* Delete handle. The KEY FIX vs the prior version:
                            `onPointerDown` STOPS PROPAGATION before bubbling
                            to the overlay. Without this, the overlay's own
                            onPointerDown fires first, calls setPointerCapture,
                            and the captured pointerup never delivers a click
                            event to this button → previous bug where the X
                            never deleted the annotation.
                            Always visible at low opacity for discoverability
                            on touch devices (no hover); full opacity on hover. */}
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onPointerUp={(e) => e.stopPropagation()}
                          onClick={(e) => { e.stopPropagation(); removeAnnotation(a.id); }}
                          aria-label={t('pdf_highlighter.remove_annotation_aria', { defaultValue: 'Remove annotation' })}
                          data-testid={`ph-remove-${a.id}`}
                          className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white text-xs shadow-md ring-2 ring-white opacity-70 hover:opacity-100 hover:scale-110 transition-all"
                          style={{ pointerEvents: 'auto' }}
                          title={t('pdf_highlighter.remove_annotation_aria', { defaultValue: 'Remove annotation' })}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                        {isEditingThis ? (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onPointerUp={(e) => e.stopPropagation()}
                            onClick={(e) => { e.stopPropagation(); commitTextDraft(); }}
                            aria-label={t('pdf_highlighter.confirm_text_aria', { defaultValue: 'Confirm text' })}
                            data-testid={`ph-confirm-${a.id}`}
                            className="absolute -top-2 -left-2 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-white text-xs shadow-md ring-2 ring-white opacity-90 hover:opacity-100 hover:scale-110 transition-all"
                            style={{ pointerEvents: 'auto' }}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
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

// ─────────────────────────────────────────────────────────────────────────
// SigTabButton — small Type/Draw/Upload tab toggle.
// ─────────────────────────────────────────────────────────────────────────
function SigTabButton({
  current, value, onClick, label,
}: { current: SigTab; value: SigTab; onClick: (v: SigTab) => void; label: string }) {
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onClick(value)}
      className={`px-3 py-1.5 text-xs font-medium rounded-t border-b-2 transition-colors ${active ? 'border-primary text-primary bg-background' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
      data-testid={`ph-sig-tab-${value}`}
      aria-pressed={active}
    >
      {label}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// ColorPicker — native <input type=color> styled as a swatch. Wraps the
// input in a button-shaped label so it's discoverable next to the preset
// palette swatches.
// ─────────────────────────────────────────────────────────────────────────
function ColorPicker({
  value, onChange, testId, aria, shape = 'square',
}: {
  value: string;
  onChange: (hex: string) => void;
  testId: string;
  aria: string;
  shape?: 'square' | 'circle';
}) {
  return (
    <label
      className={`relative inline-flex items-center justify-center h-7 w-7 cursor-pointer overflow-hidden border-2 border-dashed border-zinc-400 hover:border-zinc-900 dark:hover:border-zinc-100 ${shape === 'circle' ? 'rounded-full' : 'rounded'}`}
      style={{
        // Subtle rainbow conic so the swatch is recognizable as "custom".
        background: 'conic-gradient(from 0deg, #ef4444, #f59e0b, #84cc16, #06b6d4, #6366f1, #ec4899, #ef4444)',
      }}
      aria-label={aria}
      title={aria}
    >
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 opacity-0 cursor-pointer"
        data-testid={testId}
      />
      <span
        aria-hidden="true"
        className="block h-3 w-3 rounded-full border border-white shadow-sm"
        style={{ backgroundColor: value }}
      />
    </label>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// ModeButton — small toggle for the tool-mode selector
// ─────────────────────────────────────────────────────────────────────────
function ModeButton({
  current, value, onClick, icon, label,
}: { current: Mode; value: Mode; onClick: (v: Mode) => void; icon: React.ReactNode; label: string }) {
  const active = current === value;
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? 'default' : 'outline'}
      onClick={() => onClick(value)}
      className="gap-1.5"
      data-testid={`ph-mode-${value}`}
      aria-pressed={active}
    >
      {icon}
      {label}
    </Button>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Signature font catalog — 10 SIL OFL-licensed Google Fonts that look like
// real handwritten signatures. First 6 = curated defaults (shown immediately);
// next 4 surface behind "More styles". Mirrors the DocuSign / Adobe Sign
// "Type your signature" pattern (cards show all previews simultaneously).
// ─────────────────────────────────────────────────────────────────────────
interface SignatureFont {
  /** Exact CSS font-family token (no quoting). */
  family: string;
  /** Display label rendered under the preview card. */
  label: string;
}
const SIGNATURE_FONTS: SignatureFont[] = [
  { family: 'Great Vibes', label: 'Elegant' },
  { family: 'Allura', label: 'Classic' },
  { family: 'Sacramento', label: 'Modern' },
  { family: 'Dancing Script', label: 'Casual' },
  { family: 'Caveat', label: 'Handwritten' },
  { family: 'Homemade Apple', label: 'Natural' },
  // — More styles —
  { family: 'Pacifico', label: 'Friendly' },
  { family: 'Kaushan Script', label: 'Brush' },
  { family: 'Satisfy', label: 'Smooth' },
  { family: 'Yellowtail', label: 'Retro' },
];
const SIGNATURE_FONTS_DEFAULT_VISIBLE = 6;

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Great+Vibes&family=Allura&family=Sacramento&family=Dancing+Script:wght@400;700&family=Caveat:wght@400;700&family=Homemade+Apple&family=Pacifico&family=Kaushan+Script&family=Satisfy&family=Yellowtail&display=swap';
const GOOGLE_FONTS_LINK_ID = 'nexvert-signature-fonts';

/** Inject the combined Google Fonts <link> exactly once, lazily on first
 *  signature-pad mount. Cheap idempotent: keyed off the `<link id>` so a
 *  remount never re-injects. Also primes `<link rel=preconnect>` once. */
function ensureSignatureFonts(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(GOOGLE_FONTS_LINK_ID)) return;
  if (!document.querySelector('link[data-nexvert-fonts-preconnect]')) {
    const pc = document.createElement('link');
    pc.rel = 'preconnect';
    pc.href = 'https://fonts.gstatic.com';
    pc.crossOrigin = 'anonymous';
    pc.dataset.nexvertFontsPreconnect = 'true';
    document.head.appendChild(pc);
  }
  const link = document.createElement('link');
  link.id = GOOGLE_FONTS_LINK_ID;
  link.rel = 'stylesheet';
  link.href = GOOGLE_FONTS_HREF;
  document.head.appendChild(link);
}

type SigTab = 'type' | 'draw' | 'upload';

// ─────────────────────────────────────────────────────────────────────────
// SignaturePad — 3 tabs: Type / Draw / Upload.
// All three emit the same shape via `onSave(pngDataUrl)` so the placement
// path on the PDF doesn't care which tab produced the signature.
// ─────────────────────────────────────────────────────────────────────────
function SignaturePad({
  saved, onSave, onClear, t,
}: {
  saved: string | null;
  onSave: (dataUrl: string) => void;
  onClear: () => void;
  // ICU plural / interpolation variants pass arbitrary vars alongside
  // `defaultValue`; widen the signature so the type-checker accepts them.
  t: (k: string, opts?: { defaultValue?: string; [k: string]: unknown }) => string;
}) {
  const [tab, setTab] = useState<SigTab>('type');

  // ── Type-signature state ────────────────────────────────────────
  const [typedName, setTypedName] = useState('');
  const [selectedFont, setSelectedFont] = useState<string>(SIGNATURE_FONTS[0]!.family);
  const [showMoreFonts, setShowMoreFonts] = useState(false);

  // ── Draw-signature state ────────────────────────────────────────
  const padRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [hasInk, setHasInk] = useState(false);

  // Lazy-load Google Fonts the first time the pad mounts (never on app boot).
  useEffect(() => { ensureSignatureFonts(); }, []);

  // Reusable canvas wipe — wraps the white-fill + ctx reset so the clear
  // button and the init effect share one source of truth.
  function wipeCanvas(): void {
    const c = padRef.current; if (!c) return;
    const ctx = c.getContext('2d'); if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); // defend against any leftover transform
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }

  useEffect(() => { wipeCanvas(); }, []);

  function pointFromEvent(e: React.PointerEvent): { x: number; y: number } | null {
    const c = padRef.current; if (!c) return null;
    const rect = c.getBoundingClientRect();
    // Clamp to canvas bounds so strokes can't escape the pad even if the
    // pointer leaves while capture is held.
    const x = Math.max(0, Math.min(c.width, (e.clientX - rect.left) * (c.width / rect.width)));
    const y = Math.max(0, Math.min(c.height, (e.clientY - rect.top) * (c.height / rect.height)));
    return { x, y };
  }

  function start(e: React.PointerEvent): void {
    const p = pointFromEvent(e); if (!p) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ok */ }
    drawingRef.current = true; lastRef.current = p;
  }
  function move(e: React.PointerEvent): void {
    if (!drawingRef.current) return;
    const c = padRef.current; const ctx = c?.getContext('2d');
    const last = lastRef.current; const p = pointFromEvent(e);
    if (!c || !ctx || !last || !p) return;
    ctx.lineWidth = strokeWidth;
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    lastRef.current = p;
    if (!hasInk) setHasInk(true);
  }
  function end(): void {
    drawingRef.current = false; lastRef.current = null;
  }
  function clearPad(): void {
    wipeCanvas();
    setHasInk(false);
    // Always clear the parent-saved state too. Previously this was only
    // called via the prop, but if the user cleared without ever saving the
    // hasInk flag stayed stale — `wipeCanvas` is the authoritative reset.
    onClear();
    toast.success(t('pdf_highlighter.signature_pad_cleared', { defaultValue: 'Signature pad cleared' }));
  }
  function saveSig(): void {
    const c = padRef.current; if (!c) return;
    if (!hasInk) {
      toast.info(t('pdf_highlighter.signature_empty', { defaultValue: 'Draw something first.' }));
      return;
    }
    // Trim to non-white bounds so the placed signature isn't surrounded by
    // visible margins. Cheap pass: scan the canvas pixel data.
    const ctx = c.getContext('2d'); if (!ctx) { onSave(c.toDataURL('image/png')); return; }
    const img = ctx.getImageData(0, 0, c.width, c.height);
    let minX = c.width, minY = c.height, maxX = 0, maxY = 0, foundInk = false;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        const r = img.data[i]!; const g = img.data[i + 1]!; const b = img.data[i + 2]!;
        if (r < 240 || g < 240 || b < 240) {
          foundInk = true;
          if (x < minX) minX = x; if (x > maxX) maxX = x;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    if (!foundInk) {
      // Defensive: hasInk said yes but pixel scan said no (e.g., user erased
      // by drawing white over white). Reset the flag and bail.
      setHasInk(false);
      toast.info(t('pdf_highlighter.signature_empty', { defaultValue: 'Draw something first.' }));
      return;
    }
    // Pad the trim by a few px so strokes don't touch the edge.
    const pad = 6;
    const sx = Math.max(0, minX - pad);
    const sy = Math.max(0, minY - pad);
    const sw = Math.min(c.width, maxX + pad) - sx;
    const sh = Math.min(c.height, maxY + pad) - sy;
    const trimmed = document.createElement('canvas');
    trimmed.width = sw; trimmed.height = sh;
    const tctx = trimmed.getContext('2d');
    if (!tctx) { onSave(c.toDataURL('image/png')); return; }
    // Transparent background so placement on the PDF doesn't paint a white box.
    tctx.clearRect(0, 0, sw, sh);
    tctx.drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
    // Knock out the near-white pixels so the signature has alpha around ink.
    const tImg = tctx.getImageData(0, 0, sw, sh);
    for (let i = 0; i < tImg.data.length; i += 4) {
      const r = tImg.data[i]!; const g = tImg.data[i + 1]!; const b = tImg.data[i + 2]!;
      if (r >= 240 && g >= 240 && b >= 240) tImg.data[i + 3] = 0;
    }
    tctx.putImageData(tImg, 0, 0);
    onSave(trimmed.toDataURL('image/png'));
    toast.success(t('pdf_highlighter.signature_saved', { defaultValue: 'Signature saved — click the PDF to place it.' }));
  }

  // ─────────────────────────────────────────────────────────────────
  // Type tab — render the chosen font + name to a transparent PNG.
  // Implementation notes (from research/UX brief):
  //   - Awaits `document.fonts.load(...)` per font so we don't draw with a
  //     fallback face during cold load (otherwise the PDF gets a Times glyph).
  //   - 3× DPR scale for crisp PDF placement at any zoom.
  //   - Uses measureText.actualBoundingBox* for accurate sizing — script
  //     fonts overhang the advance-width box, so the simple `.width` alone
  //     would clip flourishes on cards like Great Vibes / Allura.
  //   - Ink color #1a1a3a (deep blue-black) reads more like real signature
  //     ink than pure black.
  // ─────────────────────────────────────────────────────────────────
  async function adoptTypedSignature(): Promise<void> {
    const name = typedName.trim();
    if (name.length < 2) {
      toast.info(t('pdf_highlighter.signature_name_required', { defaultValue: 'Type your name first.' }));
      return;
    }
    const family = selectedFont;
    const NOMINAL_PX = 96; // base render size before measure
    try {
      // Wait until the chosen font is actually available (cold-load races).
      await document.fonts.load(`${NOMINAL_PX}px "${family}"`, name);
    } catch { /* fall through to measure + draw anyway */ }

    const dpr = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
    const measureCanvas = document.createElement('canvas');
    const mctx = measureCanvas.getContext('2d'); if (!mctx) return;
    mctx.font = `${NOMINAL_PX}px "${family}", cursive`;
    const m = mctx.measureText(name);
    const left = Math.abs(m.actualBoundingBoxLeft || 0);
    const right = Math.abs(m.actualBoundingBoxRight || m.width);
    const ascent = Math.abs(m.actualBoundingBoxAscent || NOMINAL_PX * 0.8);
    const descent = Math.abs(m.actualBoundingBoxDescent || NOMINAL_PX * 0.2);
    const padX = 24; const padY = 12;
    const cssW = Math.ceil(left + right + padX * 2);
    const cssH = Math.ceil(ascent + descent + padY * 2);

    const out = document.createElement('canvas');
    out.width = Math.ceil(cssW * dpr);
    out.height = Math.ceil(cssH * dpr);
    const ctx = out.getContext('2d'); if (!ctx) return;
    ctx.scale(dpr, dpr);
    // Transparent background by default.
    ctx.font = `${NOMINAL_PX}px "${family}", cursive`;
    ctx.fillStyle = '#1a1a3a';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(name, padX + left, padY + ascent);

    onSave(out.toDataURL('image/png'));
    toast.success(t('pdf_highlighter.signature_saved', { defaultValue: 'Signature saved — click the PDF to place it.' }));
  }

  // ─────────────────────────────────────────────────────────────────
  // Upload tab — read image file, convert to dataUrl, save as-is.
  // Accepts PNG / JPG / SVG. JPG with white backgrounds is forwarded
  // as-is (user owns the choice — different from the draw pad which
  // auto-knocks-out white).
  // ─────────────────────────────────────────────────────────────────
  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>): Promise<void> { // lint-i18n-ignore
    const f = e.target.files?.[0]; if (!f) return;
    if (!f.type.startsWith('image/')) {
      toast.error(t('pdf_highlighter.signature_upload_type', { defaultValue: 'Pick an image file (PNG, JPG, or SVG).' }));
      return;
    }
    // Cap at 4 MB to keep the eventual pdf-lib embed reasonable.
    if (f.size > 4 * 1024 * 1024) {
      toast.error(t('pdf_highlighter.signature_upload_too_big', { defaultValue: 'Image is larger than 4 MB.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result; if (typeof url !== 'string') return;
      onSave(url);
      toast.success(t('pdf_highlighter.signature_uploaded', { defaultValue: 'Signature uploaded — click the PDF to place it.' }));
    };
    reader.readAsDataURL(f);
  }

  const visibleFonts = showMoreFonts ? SIGNATURE_FONTS : SIGNATURE_FONTS.slice(0, SIGNATURE_FONTS_DEFAULT_VISIBLE);
  const typedReady = typedName.trim().length >= 2;

  return (
    <div className="rounded-md border bg-muted/30 p-3 space-y-3" data-testid="ph-signature-pad">
      {/* Tab strip */}
      <div className="flex items-center gap-1 border-b pb-2" data-testid="ph-signature-tabs">
        <SigTabButton current={tab} value="type" onClick={setTab} label={t('pdf_highlighter.signature_tab_type', { defaultValue: 'Type' })} />
        <SigTabButton current={tab} value="draw" onClick={setTab} label={t('pdf_highlighter.signature_tab_draw', { defaultValue: 'Draw' })} />
        <SigTabButton current={tab} value="upload" onClick={setTab} label={t('pdf_highlighter.signature_tab_upload', { defaultValue: 'Upload' })} />
        {saved !== null ? (
          <span className="ml-auto text-xs text-emerald-700 dark:text-emerald-400" data-testid="ph-signature-status">
            ✓ {t('pdf_highlighter.signature_ready', { defaultValue: 'Saved — click the PDF to place' })}
          </span>
        ) : null}
      </div>

      {/* TYPE TAB */}
      {tab === 'type' ? (
        <div className="space-y-3" data-testid="ph-signature-type">
          <div className="space-y-1">
            <Label htmlFor="ph-sig-name" className="text-xs">
              {t('pdf_highlighter.signature_name_label', { defaultValue: 'Your full name' })}
            </Label>
            <Input
              id="ph-sig-name"
              data-testid="ph-sig-name"
              value={typedName}
              onChange={(e) => setTypedName(e.target.value)}
              placeholder={t('pdf_highlighter.signature_name_placeholder', { defaultValue: 'e.g. Alex Johnson' })}
              maxLength={80}
            />
          </div>
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2"
            data-testid="ph-sig-templates"
          >
            {visibleFonts.map((f) => {
              const isSelected = selectedFont === f.family;
              return (
                <button
                  key={f.family}
                  type="button"
                  onClick={() => setSelectedFont(f.family)}
                  className={`group flex flex-col items-center justify-center rounded-md border-2 bg-white px-3 py-2 transition-all hover:border-primary hover:shadow-sm dark:bg-zinc-900 ${isSelected ? 'border-primary ring-2 ring-primary/30' : 'border-zinc-200 dark:border-zinc-700'}`}
                  data-testid={`ph-sig-style-${f.family.replace(/\s+/g, '-').toLowerCase()}`}
                  aria-pressed={isSelected}
                  title={f.label}
                >
                  <span
                    className="block w-full truncate text-center text-3xl text-zinc-900 dark:text-zinc-100"
                    style={{ fontFamily: `"${f.family}", cursive`, lineHeight: 1.4 }}
                  >
                    {typedReady ? typedName : t('pdf_highlighter.signature_preview_placeholder', { defaultValue: 'Your Name' })}
                  </span>
                  <span className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                    {f.label}
                  </span>
                </button>
              );
            })}
          </div>
          {!showMoreFonts && SIGNATURE_FONTS.length > SIGNATURE_FONTS_DEFAULT_VISIBLE ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowMoreFonts(true)}
              data-testid="ph-sig-more-styles"
              className="text-xs"
            >
              + {t('pdf_highlighter.signature_more_styles', {
                defaultValue: 'More styles ({n})',
                n: SIGNATURE_FONTS.length - SIGNATURE_FONTS_DEFAULT_VISIBLE,
              })}
            </Button>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => { void adoptTypedSignature(); }}
              disabled={!typedReady}
              data-testid="ph-sig-adopt"
              className="gap-1.5"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {t('pdf_highlighter.signature_adopt', { defaultValue: 'Adopt and use' })}
            </Button>
            {saved !== null ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onClear()}
                data-testid="ph-sig-discard"
                className="gap-1.5"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pdf_highlighter.signature_discard', { defaultValue: 'Discard saved' })}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* DRAW TAB */}
      {tab === 'draw' ? (
        <div className="space-y-2" data-testid="ph-signature-draw">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium">
              {t('pdf_highlighter.signature_heading', { defaultValue: 'Draw your signature' })}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {t('pdf_highlighter.stroke_label', { defaultValue: 'Stroke' })}
              </span>
              {[2, 3, 5, 7].map((w) => (
                <button key={w} type="button" onClick={() => setStrokeWidth(w)}
                  aria-label={`Stroke ${w}`}
                  className={`h-6 w-6 rounded-full border-2 flex items-center justify-center ${strokeWidth === w ? 'border-zinc-900 dark:border-zinc-100' : 'border-transparent'}`}
                  data-testid={`ph-stroke-${w}`}
                >
                  <span className="rounded-full bg-zinc-900 dark:bg-zinc-100" style={{ width: w, height: w }} />
                </button>
              ))}
            </div>
          </div>
          <canvas
            ref={padRef}
            width={500} height={160}
            className="w-full max-w-md border rounded bg-white"
            style={{ touchAction: 'none', cursor: 'crosshair' }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onPointerLeave={end}
            data-testid="ph-signature-canvas"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={saveSig} data-testid="ph-signature-save" className="gap-1.5">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {t('pdf_highlighter.signature_save', { defaultValue: 'Save signature' })}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={clearPad} data-testid="ph-signature-clear" className="gap-1.5">
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('pdf_highlighter.signature_clear', { defaultValue: 'Clear pad' })}
            </Button>
            {saved === null ? (
              <span className="text-xs text-muted-foreground">
                {t('pdf_highlighter.signature_hint', { defaultValue: 'Draw above, then Save.' })}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* UPLOAD TAB */}
      {tab === 'upload' ? (
        <div className="space-y-2" data-testid="ph-signature-upload">
          <Label htmlFor="ph-sig-upload" className="text-xs">
            {t('pdf_highlighter.signature_upload_label', { defaultValue: 'Upload signature image' })}
          </Label>
          <Input
            id="ph-sig-upload"
            data-testid="ph-sig-upload-input"
            type="file"
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            onChange={(e) => { void handleUpload(e); }}
          />
          <p className="text-[11px] text-muted-foreground">
            {t('pdf_highlighter.signature_upload_hint', {
              defaultValue: 'Transparent PNG works best. Max 4 MB.',
            })}
          </p>
          {saved !== null ? (
            <div className="rounded border bg-white p-2 inline-block">
              <img src={saved} alt="" className="max-h-20 object-contain" data-testid="ph-sig-upload-preview" />
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return [r, g, b];
}
