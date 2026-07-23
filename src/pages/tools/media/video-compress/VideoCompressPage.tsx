// VideoCompress (media.video_compress) — client-side via ffmpeg.wasm (libx264 CRF).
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

export interface VideoCompressPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoCompressPage({ category, tool }: VideoCompressPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [data, setData] = useState('');
  const [fileName, setFileName] = useState('');
  const [crf, setCrf] = useState('28');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setData(await readFile(f)); setFileName(f.name);
  }
  function clear() { setData(''); setFileName(''); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_compress" toolFullSlug={slug} testidPrefix="video_compress"
      canRun={!!data && Number(crf) >= 18 && Number(crf) <= 40}
      buildInputs={() => ({ video: data, crf: Number(crf) })}
      downloadName={fileName ? fileName.replace(/\.[^.]+$/, '') + '.compressed.mp4' : 'compressed.mp4'}
      inputs={
        <div className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="video_compress-file">{t('video_compress.file_label')}</Label>
            <div className="flex items-center gap-2">
              <input ref={fileRef} id="video_compress-file" data-testid="video_compress-file" type="file" accept="video/*" onChange={onFile} className="text-sm" />
              {fileName ? (<><span className="text-sm text-muted-foreground">{fileName}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="video_compress-clear"><X className="h-4 w-4" /></Button></>)
                : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('video_compress.upload_hint')}</span>}
            </div>
          </div>
          <div className="space-y-1.5 sm:w-1/3">
            <Label htmlFor="video_compress-crf" className="text-xs">{t('video_compress.crf_label', { defaultValue: 'CRF 18–40 (lower = higher quality, 28 = default)' })}</Label>
            <Input id="video_compress-crf" data-testid="video_compress-crf" type="number" min={18} max={40} value={crf} onChange={(e) => setCrf(e.target.value)} />
          </div>
        </div>
      }
    />
  );
}
