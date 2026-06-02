// Shared video-input control. Single file picker → data URL string.
// Mirrors PdfInput (file → data URL) but accepts browser-decodable video.

import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Film, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

export interface VideoInputProps {
  value: string;
  onChange: (dataUrl: string, name?: string) => void;
  label?: string;
  testidPrefix?: string;
  maxBytes?: number; // default 100 MB
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function VideoInput({
  value, onChange, label, testidPrefix = 'video-input', maxBytes = 100 * 1024 * 1024,
}: VideoInputProps) {
  const { t } = useTranslation('tools');
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File) {
    setError(null);
    if (file.size > maxBytes) { setError(t('video_input.error_too_large', { bytes: maxBytes })); return; }
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|ogg|ogv|mov|m4v|mkv)$/i.test(file.name)) {
      setError(t('video_input.error_not_video')); return;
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
              <Film className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
              <span className="font-mono text-sm truncate" data-testid={`${testidPrefix}-filename`}>{fileName ?? t('video_input.unnamed')}</span>
            </div>
            <div className="flex gap-2 shrink-0">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-replace`} className="gap-1">
                <Upload className="h-3 w-3" />{t('video_input.replace_cta')}
              </Button>
              <Button variant="ghost" size="sm" onClick={clear} data-testid={`${testidPrefix}-clear`} className="gap-1">
                <X className="h-3 w-3" />{t('video_input.clear_cta')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-4">
            <Film className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-pick`}>
              {t('video_input.pick_cta')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('video_input.drop_help')}</p>
          </div>
        )}
        <input id={inputId} ref={fileRef} type="file" accept="video/*" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleFile(f); }}
          data-testid={`${testidPrefix}-file`} />
      </div>
      {error ? <p className="text-xs text-destructive" data-testid={`${testidPrefix}-error`}>{error}</p> : null}
    </div>
  );
}
