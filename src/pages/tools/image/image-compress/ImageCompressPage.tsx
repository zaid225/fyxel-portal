// Image Compress (image.image_compress).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['jpeg', 'webp'] as const;
type Format = (typeof FORMATS)[number];

export interface ImageCompressPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageCompressPage({ category, tool }: ImageCompressPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; original: number | null; compressed: number | null; reduction: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, original: null, compressed: null, reduction: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [quality, setQuality] = useState('0.7');
  const [format, setFormat] = useState<Format>('jpeg');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.image_compress', toolSlug: slug, inputs: { image, quality: Number(quality), format } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        dataUrl: typeof o.data_url === 'string' ? o.data_url : null,
        original: typeof o.original_byte_size === 'number' ? o.original_byte_size : null,
        compressed: typeof o.compressed_byte_size === 'number' ? o.compressed_byte_size : null,
        reduction: typeof o.reduction_pct === 'number' ? o.reduction_pct : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="icmp" label={t('image_compress.image_label')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="icmp-quality">{t('image_compress.quality_label')}</Label><Input id="icmp-quality" data-testid="icmp-quality" type="number" min={0.1} max={1} step={0.05} value={quality} onChange={(e) => setQuality(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="icmp-format">{t('image_compress.format_label')}</Label>
              <Select value={format} onValueChange={(v) => setFormat(v as Format)}><SelectTrigger id="icmp-format" data-testid="icmp-format"><SelectValue /></SelectTrigger>
                <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>)}</SelectContent></Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t('image_compress.help')}</p>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="icmp-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="icmp-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="compressed" data-testid="icmp-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="rounded-md border bg-muted/20 px-3 py-2"><div className="uppercase text-muted-foreground">{t('image_compress.original_chip')}</div><div className="font-mono tabular-nums" data-testid="icmp-original">{state.original ?? 0}</div></div>
                <div className="rounded-md border bg-muted/20 px-3 py-2"><div className="uppercase text-muted-foreground">{t('image_compress.compressed_chip')}</div><div className="font-mono tabular-nums" data-testid="icmp-compressed">{state.compressed ?? 0}</div></div>
                <div className="rounded-md border bg-green-500/10 px-3 py-2"><div className="uppercase text-muted-foreground">{t('image_compress.reduction_chip')}</div><div className="font-mono tabular-nums" data-testid="icmp-reduction">{state.reduction ?? 0}%</div></div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download={`compressed.${format}`} data-testid="icmp-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="icmp-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="icmp-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
