// Shared image-input control for image-canvas-runner tool pages.
// Accepts a file upload OR a data URL paste, yields a data URL.

import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

/**
 * Client-side raw-file ceiling for the shared AI VISION path (image-edit /
 * image-gen-with-reference / alt-text / caption / screenshot-to-code). The
 * backend caps the base64 payload at MAX_IMAGE_BASE64_BYTES = 6 MB
 * (fyxel-backend/src/services/ai/core.ts). base64 inflates raw bytes by ~4/3,
 * so ~4.4 MB of raw file ≈ ~5.9 MB of base64 — comfortably under the backend
 * cap with margin for the data-URL prefix. Keeping the FE ceiling aligned means
 * an oversize image is rejected immediately with an accurate "too large"
 * message, instead of passing the old 8 MB check and then getting a server-side
 * 413 that the shells mislabeled as a plan-upgrade prompt.
 *
 * NOTE: the AI image DETECTOR uses a deliberately higher 14 MB cap (originals
 * must arrive un-re-encoded for provenance) and sets its own maxBytes — it does
 * NOT use this constant.
 */
export const AI_VISION_MAX_IMAGE_BYTES = Math.floor(4.4 * 1024 * 1024);

export interface ImageInputProps {
  value: string;
  onChange: (dataUrl: string) => void;
  label?: string;
  testidPrefix?: string;
  maxBytes?: number; // default 8 MB
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export function ImageInput({
  value, onChange, label, testidPrefix = 'image-input', maxBytes = 8 * 1024 * 1024,
}: ImageInputProps) {
  const { t } = useTranslation('tools');
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  async function handleFile(file: File) {
    setError(null);
    if (file.size > maxBytes) {
      setError(t('image_input.error_too_large', { bytes: maxBytes }));
      return;
    }
    if (!file.type.startsWith('image/')) {
      setError(t('image_input.error_not_image'));
      return;
    }
    const url = await readFileAsDataUrl(file);
    onChange(url);
  }
  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) void handleFile(f);
  }
  function clearImage() {
    onChange('');
    if (fileRef.current) fileRef.current.value = '';
  }

  return (
    <div className="space-y-2">
      {label ? <Label htmlFor={inputId}>{label}</Label> : null}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-md border-2 border-dashed p-4 transition-colors ${dragging ? 'border-primary bg-primary/5' : 'border-muted-foreground/20'}`}
        data-testid={`${testidPrefix}-dropzone`}
      >
        {value ? (
          <div className="space-y-2">
            <img src={value} alt={t('image_input.preview_alt')}
              className="mx-auto max-h-48 rounded-md border bg-muted/20"
              data-testid={`${testidPrefix}-preview`} />
            <div className="flex justify-center gap-2">
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-replace`} className="gap-1">
                <Upload className="h-3 w-3" aria-hidden="true" />{t('image_input.replace_cta')}
              </Button>
              <Button variant="ghost" size="sm" onClick={clearImage} data-testid={`${testidPrefix}-clear`} className="gap-1">
                <X className="h-3 w-3" aria-hidden="true" />{t('image_input.clear_cta')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-6">
            <Upload className="mx-auto h-8 w-8 text-muted-foreground mb-2" aria-hidden="true" />
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid={`${testidPrefix}-pick`}>
              {t('image_input.pick_cta')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('image_input.drop_help')}</p>
          </div>
        )}
        <input
          id={inputId}
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
          }}
          data-testid={`${testidPrefix}-file`}
        />
      </div>
      {error ? <p className="text-xs text-destructive" data-testid={`${testidPrefix}-error`}>{error}</p> : null}
    </div>
  );
}
