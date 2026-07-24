// VideoTrim (media.video_trim) — client-side via ffmpeg.wasm.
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

export interface VideoTrimPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoTrimPage({ category, tool }: VideoTrimPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('10');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setFileName(f.name);
    if (f.size <= CLIENT_HARD_CAP_BYTES) { setData(await readFile(f)); } else { setData(''); }
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_trim" toolFullSlug={slug} testidPrefix="video_trim"
      canRun={!!file && Number(end) > Number(start)}
      buildInputs={() => ({ video: data, start: Number(start), end: Number(end) })}
      file={file}
      serverJob={() => ({ tool: 'video_trim', params: { start: Math.max(0, Number(start)), ...(Number(end) > Number(start) ? { end: Math.max(0, Number(end)) } : {}), mode: 'precise' } })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.trim.mp4' : 'trim.mp4'}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="video_trim-file">{t('video_trim.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="video_trim-file" data-testid="video_trim-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_trim-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_trim.upload_hint')}</span>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="video_trim-s" className="text-xs">{t('video_trim.start_label')}</Label>
              <Input id="video_trim-s" data-testid="video_trim-s" type="number" min={0} step="0.1" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="video_trim-e" className="text-xs">{t('video_trim.end_label')}</Label>
              <Input id="video_trim-e" data-testid="video_trim-e" type="number" min={0} step="0.1" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          </div>
        </div>
      }
    />
  );
}
