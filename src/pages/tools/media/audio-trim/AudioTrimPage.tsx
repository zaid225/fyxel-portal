// AudioTrim (media.audio_trim) — client-side via ffmpeg.wasm.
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

export interface AudioTrimPageProps { category: PublicCategory; tool: PublicTool; }
export default function AudioTrimPage({ category, tool }: AudioTrimPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('10');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.audio_trim" toolFullSlug={slug} testidPrefix="audio_trim"
      canRun={!!data && Number(end) > Number(start)}
      buildInputs={() => ({ audio: data, start: Number(start), end: Number(end) })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.trim' + (fileName.match(/\.[^.]+$/)?.[0] ?? '.mp3') : 'audio.trim.mp3'}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="audio_trim-file">{t('audio_trim.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="audio_trim-file" data-testid="audio_trim-file" type="file" accept="audio/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="audio_trim-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('audio_trim.upload_hint')}</span>}
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="audio_trim-s" className="text-xs">{t('audio_trim.start_label')}</Label>
              <Input id="audio_trim-s" data-testid="audio_trim-s" type="number" min={0} step="0.1" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="audio_trim-e" className="text-xs">{t('audio_trim.end_label')}</Label>
              <Input id="audio_trim-e" data-testid="audio_trim-e" type="number" min={0} step="0.1" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
          </div>
        </div>
      }
    />
  );
}
