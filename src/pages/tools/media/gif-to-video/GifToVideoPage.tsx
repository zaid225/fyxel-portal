// GifToVideo (media.gif_to_video) — client-side via ffmpeg.wasm.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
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

export interface GifToVideoPageProps { category: PublicCategory; tool: PublicTool; }
export default function GifToVideoPage({ category, tool }: GifToVideoPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.gif_to_video" toolFullSlug={slug} testidPrefix="gif_to_video"
      canRun={!!data} buildInputs={() => ({ gif: data })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.mp4' : 'video.mp4'}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="gif_to_video-file">{t('gif_to_video.file_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="gif_to_video-file" data-testid="gif_to_video-file" type="file" accept="image/gif" onChange={onFile} className="text-sm" />
            {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="gif_to_video-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('gif_to_video.upload_hint')}</span>}
          </div>
        </div>
      }
    />
  );
}
