// Image Batch Convert (file_conversion.image_batch_convert).
import { useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import { readFileAsDataUrl, FileTooLargeError, formatBytes, DEFAULT_UPLOAD_MAX_BYTES } from '@/lib/file-read';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Result { index: number; ok: boolean; data_url?: string; byte_size?: number; original_size?: number; reduction_pct?: number; error?: string }

// Caps size (via the shared helper) so a huge pick can't OOM the tab before
// the runner sees it; preserves the {name,data} shape the caller expects.
async function readFile(f: File): Promise<{ name: string; data: string }> {
  return { name: f.name, data: await readFileAsDataUrl(f) };
}

export interface ImageBatchConvertPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageBatchConvertPage({ category, tool }: ImageBatchConvertPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<{ name: string; data: string }[]>([]);
  const [format, setFormat] = useState('webp');
  const [quality, setQuality] = useState('0.85');
  const [results, setResults] = useState<Result[]>([]);
  const [err, setErr] = useState<string | null>(null);
  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    try {
      const all = await Promise.all(Array.from(list).map(readFile));
      setFiles(all);
      setResults([]);
      setErr(null);
    } catch (readErr) {
      setErr(readErr instanceof FileTooLargeError
        ? t('shell.error_file_too_large', { defaultValue: `A file is too large (max ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)}).`, name: '', size: formatBytes(DEFAULT_UPLOAD_MAX_BYTES) })
        : t('shell.error_file_read', { defaultValue: 'Could not read one of the selected files.', name: '' }));
    }
  }
  function clear() { setFiles([]); setResults([]); setErr(null); if (fileRef.current) fileRef.current.value = ''; }
  async function run() {
    if (files.length === 0) return;
    setErr(null);
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.image_batch_convert', toolSlug: slug, inputs: { images: files.map((f) => f.data), format, quality: Number(quality) } });
    if (r.ok) setResults(((r.outputs as Record<string, unknown>).results as Result[]) ?? []);
    else { setResults([]); setErr(r.errorMessage); }
  }
  const okCount = results.filter((r) => r.ok).length;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="ibc-files">{t('image_batch_convert.files_label')}</Label>
          <div className="flex items-center gap-2">
            <input ref={fileRef} id="ibc-files" data-testid="ibc-files" type="file" accept="image/*" multiple onChange={onFiles} className="text-sm" />
            {files.length > 0 ? (<><span className="text-sm text-muted-foreground">{t('image_batch_convert.selected_chip', { n: files.length })}</span><Button variant="ghost" size="icon" onClick={clear} data-testid="ibc-clear"><X className="h-4 w-4" /></Button></>)
              : <span className="text-xs text-muted-foreground"><Upload className="inline h-3.5 w-3.5" /> {t('image_batch_convert.upload_hint')}</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="ibc-fmt">{t('image_batch_convert.format_label')}</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger id="ibc-fmt" data-testid="ibc-fmt"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="png">PNG</SelectItem><SelectItem value="jpg">JPG</SelectItem><SelectItem value="webp">WebP</SelectItem></SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label htmlFor="ibc-q">{t('image_batch_convert.quality_label')}</Label>
              <Input id="ibc-q" data-testid="ibc-q" type="number" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={files.length === 0} size="lg" className="gap-2" data-testid="ibc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {results.length > 0 ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground" data-testid="ibc-summary">{t('image_batch_convert.summary', { ok: okCount, total: results.length })}</p>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="ibc-results">
              {results.map((res) => {
                const name = files[res.index]?.name ?? `image-${res.index}`;
                const outName = name.replace(/\.[^.]+$/, '') + '.' + (format === 'jpeg' ? 'jpg' : format);
                return (
                  <li key={res.index} className="rounded-md border bg-muted/10 p-2">
                    {res.ok ? (
                      <>
                        <img src={res.data_url} alt="" className="block max-h-32 mx-auto rounded" />
                        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                          <span className="truncate" data-testid={`ibc-name-${res.index}`}>{name}</span>
                          <a href={res.data_url} download={outName} className="inline-flex items-center gap-1 text-primary hover:underline" data-testid={`ibc-dl-${res.index}`}>
                            <Download className="h-3 w-3" />{outName}
                          </a>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {Math.round(Number(res.byte_size) / 1024)} KB · {res.reduction_pct! >= 0 ? `↓${res.reduction_pct}%` : `↑${-res.reduction_pct!}%`}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-destructive" data-testid={`ibc-err-${res.index}`}>{name}: {res.error}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
