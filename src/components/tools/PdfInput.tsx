// Shared PDF-input control. Single file picker → data URL string.

import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FileText, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

export interface PdfInputProps {
  value: string;
  onChange: (dataUrl: string, name?: string) => void;
  label?: string;
  testidPrefix?: string;
  maxBytes?: number; // default 25 MB
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function PdfInput({
  value, onChange, label, testidPrefix = 'pdf-input', maxBytes = 25 * 1024 * 1024,
}: PdfInputProps) {
  const { t } = useTranslation('tools');
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    if (file.size > maxBytes) { setError(t('pdf_input.error_too_large', { bytes: maxBytes })); return; }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError(t('pdf_input.error_not_pdf')); return;
    }
    const url = await readFileAsDataUrl(file);
    setFileName(file.name);
    onChange(url, file.name);
  }
  function clear() {
    setFileName(null);
    onChange('');
    if (fileRef.current) fileRef.current.value = '';
  }

  return (
    <div className="space-y-2">
      {label ? <Label htmlFor={inputId}>{label}</Label> : null}
      <div className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
        data-testid={`${testidPrefix}-dropzone`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void handleFile(f); }}>
        {value ? (
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
              <span className="font-mono text-sm truncate" data-testid={`${testidPrefix}-filename`}>{fileName ?? t('pdf_input.unnamed')}</span>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-replace`} className="gap-1">
                <Upload className="h-3 w-3" />{t('pdf_input.replace_cta')}
              </Button>
              <Button variant="ghost" size="sm" onClick={clear} data-testid={`${testidPrefix}-clear`} className="gap-1">
                <X className="h-3 w-3" />{t('pdf_input.clear_cta')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-4">
            <FileText className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-pick`}>
              {t('pdf_input.pick_cta')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('pdf_input.drop_help')}</p>
          </div>
        )}
        <input id={inputId} ref={fileRef} type="file" accept="application/pdf,.pdf" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
          data-testid={`${testidPrefix}-file`} />
      </div>
      {error ? <p className="text-xs text-destructive" data-testid={`${testidPrefix}-error`}>{error}</p> : null}
    </div>
  );
}
