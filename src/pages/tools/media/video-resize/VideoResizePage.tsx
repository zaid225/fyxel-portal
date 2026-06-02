// VideoResize (media.video_resize) — client-side via ffmpeg.wasm.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { FfmpegToolShell } from '@/components/tools/FfmpegToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

async function readFile(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
    r.onerror = () => reject(new Error('read fail'));
    r.readAsDataURL(f);
  });
}

export interface VideoResizePageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoResizePage({ category, tool }: VideoResizePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [width, setWidth] = useState('1280');
  const [height, setHeight] = useState('720');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_resize" toolFullSlug={slug} testidPrefix="video_resize"
      canRun={!!data && Number(width) > 0 && Number(height) > 0}
      buildInputs={() => ({ video: data, width: Number(width), height: Number(height) })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + `.${width}x${height}.mp4` : 'resized.mp4'}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="video_resize-file">{t('video_resize.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="video_resize-file" data-testid="video_resize-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_resize-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_resize.upload_hint')}</span>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="video_resize-w" className="text-xs">{t('video_resize.width_label')}</Label>
              <Input id="video_resize-w" data-testid="video_resize-w" type="number" min={1} value={width} onChange={(e) => setWidth(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="video_resize-h" className="text-xs">{t('video_resize.height_label')}</Label>
              <Input id="video_resize-h" data-testid="video_resize-h" type="number" min={1} value={height} onChange={(e) => setHeight(e.target.value)} /></div>
          </div>
        </div>
      }
    />
  );
}
