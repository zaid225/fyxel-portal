// Handwriting to Text (OCR) (student.handwriting_ocr).
//
// In-browser OCR via Tesseract.js (lazy-loaded — the WASM + language model
// is ~5MB so we never pull it onto the initial bundle).
//
// Pure client-side, no upload, no API.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanText, Copy, Download } from 'lucide-react';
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

export interface HandwritingOcrPageProps { category: PublicCategory; tool: PublicTool; }
export default function HandwritingOcrPage({ category, tool }: HandwritingOcrPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>;
}

function Body() {
  const { t } = useTranslation('tools');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [lang, setLang] = useState('eng');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [text, setText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>): void {
    const f = e.target.files?.[0]; if (!f) return;
    setImageFile(f);
    setImageUrl(URL.createObjectURL(f));
    setText(''); setConfidence(null); setError(null);
  }

  async function recognize(): Promise<void> {
    if (!imageFile) {
      setError(t('handwriting_ocr.err_no_image', { defaultValue: 'Pick an image first.' }));
      return;
    }
    setBusy(true); setError(null); setProgress(0); setText(''); setConfidence(null);
    try {
      // Lazy-load Tesseract — ~5MB WASM + lang model, never on initial chunk.
      const Tesseract = await import('tesseract.js');
      const result = await Tesseract.recognize(imageFile, lang, {
        logger: (m: { status?: string; progress?: number }) => {
          if (typeof m.progress === 'number') setProgress(Math.round(m.progress * 100));
        },
      });
      setText(result.data.text);
      setConfidence(Math.round(result.data.confidence));
      toast.success(t('handwriting_ocr.ok', { defaultValue: 'OCR complete' }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      toast.error(t('handwriting_ocr.err', { defaultValue: 'OCR failed' }));
    } finally { setBusy(false); }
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

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <ScanText className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('handwriting_ocr.input_heading', { defaultValue: 'Upload image' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ho-file">{t('handwriting_ocr.file_label', { defaultValue: 'Image file' })}</Label>
              <Input id="ho-file" data-testid="ho-file" type="file" accept="image/*" onChange={handleFile} />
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
            <Button onClick={recognize} disabled={busy || !imageFile} data-testid="ho-run" className="gap-1.5">
              <ScanText className="h-4 w-4" aria-hidden="true" />
              {busy
                ? t('handwriting_ocr.running', { defaultValue: 'Running…' }) + ` ${progress}%`
                : t('handwriting_ocr.run', { defaultValue: 'Extract text' })}
            </Button>
            {confidence !== null ? (
              <Badge variant="outline" data-testid="ho-confidence">
                {t('handwriting_ocr.confidence', { defaultValue: 'Confidence' })}: {confidence}%
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('handwriting_ocr.notice', { defaultValue: 'Runs entirely in your browser. The first run downloads ~5 MB of language data.' })}
          </p>
          {error !== null ? <p className="text-xs text-rose-600 dark:text-rose-400" data-testid="ho-error">{error}</p> : null}
        </CardContent>
      </Card>

      {imageUrl !== null ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('handwriting_ocr.preview_heading', { defaultValue: 'Image preview' })}</CardTitle>
          </CardHeader>
          <CardContent>
            <img src={imageUrl} alt="" className="max-h-72 rounded-md border" data-testid="ho-preview" />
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
                data-testid="ho-text" rows={10} value={text} onChange={(e) => setText(e.target.value)}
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
              {t('handwriting_ocr.empty', { defaultValue: 'Upload an image and click Extract text to see results.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
