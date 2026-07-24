// VideoConvert (media.video_convert) — client-side via ffmpeg.wasm.
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

export interface VideoConvertPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoConvertPage({ category, tool }: VideoConvertPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState('mp4');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setFileName(f.name);
    if (f.size <= CLIENT_HARD_CAP_BYTES) { setData(await readFile(f)); } else { setData(''); }
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_convert" toolFullSlug={slug} testidPrefix="video_convert"
      canRun={!!file} buildInputs={() => ({ video: data, format })}
      file={file}
      serverJob={() => ({ tool: 'video_format_convert', params: { target: format, mode: 'auto' } })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + `.${format}` : `converted.${format}`}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="video_convert-file">{t('video_convert.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="video_convert-file" data-testid="video_convert-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_convert-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_convert.upload_hint')}</span>}
            </div>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="video_convert-fmt">{t('video_convert.format_label')}</Label>
            <Select value={format} onValueChange={setFormat}>
              <SelectTrigger id="video_convert-fmt" data-testid="video_convert-fmt"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="mp4">MP4</SelectItem>
                <SelectItem value="webm">WEBM</SelectItem>
                <SelectItem value="mov">MOV</SelectItem>
                <SelectItem value="mkv">MKV</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
