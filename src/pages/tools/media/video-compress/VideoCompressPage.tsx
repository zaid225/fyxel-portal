// VideoCompress (media.video_compress) — client-side via ffmpeg.wasm (libx264 CRF).
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

type ClientCompress = { crf: number; preset: string; maxHeight: number };
export function toServerCompressParams({ crf, preset, maxHeight }: ClientCompress): { quality: 'high' | 'balanced' | 'small' | 'tiny'; speed: 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow'; maxHeight?: number } {
  const quality = crf <= 20 ? 'high' : crf <= 26 ? 'balanced' : crf <= 32 ? 'small' : 'tiny';
  const speed = preset === 'ultrafast' ? 'veryfast'
    : preset === 'slower' ? 'slow'
    : (['veryfast', 'faster', 'fast', 'medium', 'slow'] as const).includes(preset as never) ? (preset as 'veryfast' | 'faster' | 'fast' | 'medium' | 'slow')
    : 'medium';
  return { quality, speed, ...(maxHeight > 0 ? { maxHeight } : {}) };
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
  const [file, setFile] = useState<File | null>(null);
  const [crf, setCrf] = useState('28');
  const [preset, setPreset] = useState('veryfast');
  const [maxHeight, setMaxHeight] = useState('0');
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setFile(f);
    setFileName(f.name);
    if (f.size <= CLIENT_HARD_CAP_BYTES) { setData(await readFile(f)); } else { setData(''); }
  }
  function clear() { setData(''); setFileName(''); setFile(null); if (fileRef.current) fileRef.current.value = ''; }
  return (
    <FfmpegToolShell toolId="media.video_compress" toolFullSlug={slug} testidPrefix="video_compress"
      canRun={!!file && Number(crf) >= 18 && Number(crf) <= 40}
      buildInputs={() => ({ video: data, crf: Number(crf), preset, max_height: Number(maxHeight) })}
      file={file}
      serverJob={() => ({ tool: 'video_compress', params: toServerCompressParams({ crf: Number(crf), preset, maxHeight: Number(maxHeight) }) })}
      onRestore={(input) => {
        if (typeof input.crf === 'number') setCrf(String(input.crf));
        if (typeof input.preset === 'string') setPreset(input.preset);
        if (typeof input.max_height === 'number') setMaxHeight(String(input.max_height));
      }}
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
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="video_compress-crf" className="text-xs">{t('video_compress.crf_label', { defaultValue: 'CRF 18–40 (lower = higher quality, 28 = default)' })}</Label>
              <Input id="video_compress-crf" data-testid="video_compress-crf" type="number" min={18} max={40} value={crf} onChange={(e) => setCrf(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('video_compress.speed_label', { defaultValue: 'Speed' })}</Label>
              <Select value={preset} onValueChange={setPreset}>
                <SelectTrigger data-testid="video_compress-preset"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ultrafast">{t('video_compress.speed_fastest', { defaultValue: 'Fastest (larger file)' })}</SelectItem>
                  <SelectItem value="veryfast">{t('video_compress.speed_fast', { defaultValue: 'Fast (recommended)' })}</SelectItem>
                  <SelectItem value="medium">{t('video_compress.speed_balanced', { defaultValue: 'Balanced' })}</SelectItem>
                  <SelectItem value="slower">{t('video_compress.speed_smallest', { defaultValue: 'Smallest (slowest)' })}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">{t('video_compress.resolution_label', { defaultValue: 'Max resolution' })}</Label>
              <Select value={maxHeight} onValueChange={setMaxHeight}>
                <SelectTrigger data-testid="video_compress-resolution"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">{t('video_compress.resolution_source', { defaultValue: 'Keep original' })}</SelectItem>
                  <SelectItem value="1080">1080p</SelectItem>
                  <SelectItem value="720">720p</SelectItem>
                  <SelectItem value="480">480p</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {t('video_compress.speed_hint', { defaultValue: 'In-browser encoding is single-threaded — a faster speed or a lower max resolution finishes sooner. Downscaling large (4K/phone) videos is the biggest time saver.' })}
          </p>
        </div>
      }
    />
  );
}
