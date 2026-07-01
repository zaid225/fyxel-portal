// Upload control that extracts plain TEXT from a file (PDF / DOCX / TXT / MD)
// entirely client-side, then hands the text up. Drag-drop + picker, matching
// PdfInput's look. Used by the AI Text Humanizer's "Upload" tab.

import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Loader2, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { extractTextFromFile, UPLOAD_ACCEPT } from '@/lib/tools/extract-text';

export interface FileTextInputProps {
  /** Called with the extracted plain text (and the source filename). */
  onExtract: (text: string, fileName: string) => void;
  testidPrefix?: string;
}

export function FileTextInput({ onExtract, testidPrefix = 'file-text' }: FileTextInputProps) {
  const { t } = useTranslation('tools');
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    setBusy(true);
    try {
      const { text, kind, pages } = await extractTextFromFile(file);
      setFileName(pages ? `${file.name} · ${pages}p · ${kind}` : `${file.name} · ${kind}`);
      onExtract(text, file.name);
    } catch (e) {
      setFileName(null);
      setError(e instanceof Error ? e.message : t('text_humanizer.upload_error', { defaultValue: 'Could not read that file.' }));
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    setFileName(null);
    setError(null);
    onExtract('', '');
    if (fileRef.current) fileRef.current.value = '';
  }

  return (
    <div className="space-y-2">
      <div
        className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
        data-testid={`${testidPrefix}-dropzone`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void handleFile(f); }}
      >
        {busy ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {t('text_humanizer.upload_extracting', { defaultValue: 'Extracting text…' })}
          </div>
        ) : fileName ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate font-mono text-xs" data-testid={`${testidPrefix}-filename`}>{fileName}</span>
            </div>
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="gap-1">
                <Upload className="h-3 w-3" />{t('text_humanizer.upload_replace', { defaultValue: 'Replace' })}
              </Button>
              <Button variant="ghost" size="sm" onClick={clear} className="gap-1">
                <X className="h-3 w-3" />{t('text_humanizer.upload_clear', { defaultValue: 'Clear' })}
              </Button>
            </div>
          </div>
        ) : (
          <div className="py-4 text-center">
            <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-pick`}>
              {t('text_humanizer.upload_pick', { defaultValue: 'Choose a PDF, Word, or text file' })}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              {t('text_humanizer.upload_help', { defaultValue: 'or drop it here · PDF, DOCX, TXT, MD · extracted in your browser' })}
            </p>
          </div>
        )}
        <input
          id={inputId}
          ref={fileRef}
          type="file"
          accept={UPLOAD_ACCEPT}
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
          data-testid={`${testidPrefix}-file`}
        />
      </div>
      {error ? <p className="text-xs text-destructive" data-testid={`${testidPrefix}-error`}>{error}</p> : null}
    </div>
  );
}
