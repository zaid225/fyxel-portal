// HEIC → JPG (image.heic_to_jpg).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileImage, Play, Upload, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HeicToJpgPageProps { category: PublicCategory; tool: PublicTool; }
export default function HeicToJpgPage({ category, tool }: HeicToJpgPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; inSize: number | null; outSize: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, inSize: null, outSize: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState('');
  const [fileName, setFileName] = useState('');
  const [quality, setQuality] = useState('0.9');
  const [state, setState] = useState<S>(I);
  function pick(f: File) {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImage(reader.result);
        setFileName(f.name);
        setState(I);
      }
    };
    reader.readAsDataURL(f);
  }
  function clear() { setImage(''); setFileName(''); setState(I); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.heic_to_jpg', toolSlug: slug, inputs: { image, quality: Number(quality) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        inSize: typeof o.input_byte_size === 'number' ? o.input_byte_size : null,
        outSize: typeof o.output_byte_size === 'number' ? o.output_byte_size : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>{t('heic_to_jpg.image_label')}</Label>
            <div className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) pick(f); }}>
              {image ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileImage className="h-5 w-5 text-muted-foreground shrink-0" />
                    <span className="font-mono text-sm truncate" data-testid="heic-filename">{fileName}</span>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="gap-1" data-testid="heic-replace"><Upload className="h-3 w-3" />{t('heic_to_jpg.replace_cta')}</Button>
                    <Button variant="ghost" size="sm" onClick={clear} className="gap-1" data-testid="heic-clear"><X className="h-3 w-3" />{t('heic_to_jpg.clear_cta')}</Button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4">
                  <FileImage className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="heic-pick">{t('heic_to_jpg.pick_cta')}</Button>
                  <p className="mt-2 text-xs text-muted-foreground">{t('heic_to_jpg.drop_help')}</p>
                </div>
              )}
              <input ref={fileRef} type="file" accept=".heic,.heif,image/heic,image/heif" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} data-testid="heic-file" />
            </div>
          </div>
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="heic-quality">{t('heic_to_jpg.quality_label')}</Label>
            <Input id="heic-quality" data-testid="heic-quality" type="number" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(e.target.value)} />
          </div>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="heic-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="heic-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="converted" data-testid="heic-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download={`${fileName.replace(/\.(heic|heif)$/i, '')}.jpg`} data-testid="heic-download"><Download className="h-4 w-4" />{t('heic_to_jpg.download_cta')}</a></Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.inSize !== null ? <span data-testid="heic-in">In: {state.inSize}B</span> : null}
                  {state.outSize !== null ? <span data-testid="heic-out">Out: {state.outSize}B</span> : null}
                  {state.ms !== null ? <span data-testid="heic-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="heic-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
