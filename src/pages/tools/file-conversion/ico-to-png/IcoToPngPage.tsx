// ICO → PNG (file_conversion.ico_to_png).
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileImage, Play, Upload, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface IcoToPngPageProps { category: PublicCategory; tool: PublicTool; }
export default function IcoToPngPage({ category, tool }: IcoToPngPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; w: number | null; h: number | null; frameCount: number | null; sourceFormat: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, w: null, h: null, frameCount: null, sourceFormat: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [ico, setIco] = useState('');
  const [fileName, setFileName] = useState('');
  const [state, setState] = useState<S>(I);
  async function pick(f: File) {
    try {
      const dataUrl = await readFileAsDataUrl(f);
      setIco(dataUrl); setFileName(f.name); setState(I);
    } catch (err) {
      const em = err instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `"${f.name}" is too large (max ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}).`, name: f.name, size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: `Could not read "${f.name}".`, name: f.name });
      setState({ ...I, status: 'error', ec: 'VALIDATION_FAILED', em });
    }
  }
  function clear() { setIco(''); setFileName(''); setState(I); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (!ico) return;
    setState({ ...I, status: 'running' });
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.ico_to_png', toolSlug: slug, inputs: { ico } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        w: typeof o.width === 'number' ? o.width : null,
        h: typeof o.height === 'number' ? o.height : null,
        frameCount: typeof o.frame_count === 'number' ? o.frame_count : null,
        sourceFormat: typeof o.source_format === 'string' ? o.source_format : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label>{t('ico_to_png.ico_label')}</Label>
            <div className="rounded-md border-2 border-dashed border-muted-foreground/20 p-4"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) pick(f); }}>
              {ico ? (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileImage className="h-5 w-5 text-muted-foreground shrink-0" />
                    <span className="font-mono text-sm truncate" data-testid="ico2png-filename">{fileName}</span>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} className="gap-1"><Upload className="h-3 w-3" />{t('ico_to_png.replace_cta')}</Button>
                    <Button variant="ghost" size="sm" onClick={clear} className="gap-1"><X className="h-3 w-3" />{t('ico_to_png.clear_cta')}</Button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4">
                  <FileImage className="mx-auto h-8 w-8 text-muted-foreground mb-2" />
                  <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} data-testid="ico2png-pick">{t('ico_to_png.pick_cta')}</Button>
                  <p className="mt-2 text-xs text-muted-foreground">{t('ico_to_png.drop_help')}</p>
                </div>
              )}
              <input ref={fileRef} type="file" accept=".ico,image/x-icon,image/vnd.microsoft.icon" className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} data-testid="ico2png-file" />
            </div>
          </div>
          <Button onClick={run} disabled={!ico || state.status === 'running'} size="lg" className="gap-2" data-testid="ico2png-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ico2png-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <div className="flex items-center justify-center rounded-md bg-white border p-8"><img src={state.dataUrl} alt="ico" data-testid="ico2png-preview" style={{ imageRendering: 'pixelated' }} /></div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download={`${fileName.replace(/\.ico$/i, '')}.png`} data-testid="ico2png-download"><Download className="h-4 w-4" />{t('ico_to_png.download_cta')}</a></Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.w !== null ? <span data-testid="ico2png-dims">{state.w}×{state.h}</span> : null}
                  {state.frameCount !== null ? <span data-testid="ico2png-frames">{t('ico_to_png.frames_chip', { n: state.frameCount })}</span> : null}
                  {state.sourceFormat !== null ? <span data-testid="ico2png-source">src: {state.sourceFormat}</span> : null}
                </div>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ico2png-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
