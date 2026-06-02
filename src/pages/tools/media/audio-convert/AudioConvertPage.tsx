// AudioConvert (media.audio_convert) — client-side via ffmpeg.wasm.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

export interface AudioConvertPageProps { category: PublicCategory; tool: PublicTool; }
export default function AudioConvertPage({ category, tool }: AudioConvertPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [format, setFormat] = useState('mp3');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.audio_convert" toolFullSlug={slug} testidPrefix="audio_convert"
      canRun={!!data} buildInputs={() => ({ audio: data, format })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + `.${format}` : `audio.${format}`}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="audio_convert-file">{t('audio_convert.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="audio_convert-file" data-testid="audio_convert-file" type="file" accept="audio/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="audio_convert-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('audio_convert.upload_hint')}</span>}
            </div>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="audio_convert-fmt">{t('audio_convert.format_label')}</Label>
            <Select value={format} onValueChange={setFormat}>
              <SelectTrigger id="audio_convert-fmt" data-testid="audio_convert-fmt"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mp3">MP3</SelectItem>
                <SelectItem value="wav">WAV</SelectItem>
                <SelectItem value="ogg">OGG</SelectItem>
                <SelectItem value="flac">FLAC</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
