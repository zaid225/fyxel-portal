// VideoExtractAudio (media.video_extract_audio) — client-side via ffmpeg.wasm (mp3).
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

export interface VideoExtractAudioPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoExtractAudioPage({ category, tool }: VideoExtractAudioPageProps) {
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
    <FfmpegToolShell toolId="media.video_extract_audio" toolFullSlug={slug} testidPrefix="video_extract_audio"
      canRun={!!data} buildInputs={() => ({ video: data })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.mp3' : 'audio.mp3'}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="video_extract_audio-file">{t('video_extract_audio.file_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="video_extract_audio-file" data-testid="video_extract_audio-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
            {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_extract_audio-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_extract_audio.upload_hint')}</span>}
          </div>
        </div>
      }
    />
  );
}
