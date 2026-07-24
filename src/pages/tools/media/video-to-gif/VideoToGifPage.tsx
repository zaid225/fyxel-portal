// VideoToGif (media.video_to_gif) — client-side via ffmpeg.wasm (palettegen-light).
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';
import { CLIENT_HARD_CAP_BYTES } from '@/lib/media-routing';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

async function readFile(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => reject(new Error('read fail'));
    r.readAsDataURL(f);
  });
}

export interface VideoToGifPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoToGifPage({ category, tool }: VideoToGifPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fps, setFps] = useState('12');
  const [width, setWidth] = useState('480');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setFileName(f.name);
    if (f.size <= CLIENT_HARD_CAP_BYTES) { setData(await readFile(f)); } else { setData(''); }
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_to_gif" toolFullSlug={slug} testidPrefix="video_to_gif"
      canRun={!!file && Number(fps) > 0 && Number(width) > 0}
      buildInputs={() => ({ video: data, fps: Number(fps), width: Number(width) })}
      file={file}
      serverJob={() => ({ tool: 'video_to_gif', params: { fps: Math.min(30, Math.max(5, Number(fps))), width: Math.min(1280, Math.max(64, Number(width))), highQuality: true, loop: true } })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.gif' : 'animation.gif'}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="video_to_gif-file">{t('video_to_gif.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="video_to_gif-file" data-testid="video_to_gif-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_to_gif-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_to_gif.upload_hint')}</span>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="video_to_gif-fps" className="text-xs">{t('video_to_gif.fps_label', { defaultValue: 'FPS' })}</Label>
              <Input id="video_to_gif-fps" data-testid="video_to_gif-fps" type="number" min={1} max={30} value={fps} onChange={(e) => setFps(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="video_to_gif-w" className="text-xs">{t('video_to_gif.width_label', { defaultValue: 'Width (px)' })}</Label>
              <Input id="video_to_gif-w" data-testid="video_to_gif-w" type="number" min={1} value={width} onChange={(e) => setWidth(e.target.value)} /></div>
          </div>
        </div>
      }
    />
  );
}
