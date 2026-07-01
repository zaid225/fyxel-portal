// Client-side text extraction from uploaded files.
//
// PDF   → pdfjs-dist (per-page text layer)
// DOCX  → mammoth (raw text)
// TXT / MD / anything text-like → FileReader.readAsText
//
// Everything runs IN THE BROWSER — the file never leaves the device (privacy +
// speed). Heavy libs (pdfjs, mammoth) are dynamically imported so they only load
// when a user actually uploads a file, keeping the humanizer page's initial
// bundle small.

export interface ExtractedText {
  text: string;
  kind: 'pdf' | 'docx' | 'text';
  /** PDF page count when known. */
  pages?: number;
}

/** Upload cap — matches the PdfInput default. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Accept attribute for the file picker. */
export const UPLOAD_ACCEPT = '.pdf,.docx,.txt,.md,.markdown,.text,application/pdf,text/plain';

// pdfjs is loaded once and its worker wired up lazily on first PDF.
let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function loadPdfjs(): Promise<typeof import('pdfjs-dist')> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const pdfjs = await import('pdfjs-dist');
      const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      return pdfjs;
    })();
  }
  return pdfjsPromise;
}

async function extractPdf(buf: ArrayBuffer): Promise<ExtractedText> {
  const pdfjs = await loadPdfjs();
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const parts: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((it) => (typeof (it as { str?: unknown }).str === 'string' ? (it as { str: string }).str : ''))
      .join(' ');
    parts.push(line);
  }
  const text = parts.join('\n\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return { text, kind: 'pdf', pages: pdf.numPages };
}

async function extractDocx(buf: ArrayBuffer): Promise<ExtractedText> {
  const mammoth = await import('mammoth');
  const { value } = await mammoth.extractRawText({ arrayBuffer: buf });
  return { text: value.trim(), kind: 'docx' };
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsText(file);
  });
}

/**
 * Extract plain text from an uploaded file. Throws with a user-facing message on
 * an oversized file, an unreadable file, or a scanned PDF that has no text layer.
 */
export async function extractTextFromFile(file: File): Promise<ExtractedText> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('That file is over the 25 MB limit.');
  }
  const name = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isDocx =
    name.endsWith('.docx') || file.type.includes('officedocument.wordprocessingml');

  let result: ExtractedText;
  if (isPdf) {
    result = await extractPdf(await file.arrayBuffer());
  } else if (isDocx) {
    result = await extractDocx(await file.arrayBuffer());
  } else {
    result = { text: (await readAsText(file)).trim(), kind: 'text' };
  }

  if (!result.text) {
    throw new Error(
      isPdf
        ? 'No selectable text found — this looks like a scanned PDF (image only).'
        : 'The file appears to be empty.',
    );
  }
  return result;
}
