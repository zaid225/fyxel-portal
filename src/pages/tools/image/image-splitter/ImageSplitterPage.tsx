// Image Splitter (image.image_splitter).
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

interface Tile { row: number; col: number; index: number; data_url: string; width: number; height: number }

export interface ImageSplitterPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageSplitterPage({ category, tool }: ImageSplitterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [cols, setCols] = useState('3');
  const [rows, setRows] = useState('3');
  const [format, setFormat] = useState('png');
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    if (!image) return;
    setErr(null);
    const r = await imageCanvasRunner.run({ toolId: 'image.image_splitter', toolSlug: slug, inputs: { image, cols: Number(cols), rows: Number(rows), format } });
    if (r.ok) setTiles(((r.outputs as Record<string, unknown>).tiles as Tile[]) ?? []);
    else { setTiles([]); setErr(r.errorMessage); }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="is-img" label={t('image_splitter.image_label')} />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="is-cols">{t('image_splitter.cols_label')}</Label>
              <Input id="is-cols" data-testid="is-cols" type="number" min={1} max={20} value={cols} onChange={(e) => setCols(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="is-rows">{t('image_splitter.rows_label')}</Label>
              <Input id="is-rows" data-testid="is-rows" type="number" min={1} max={20} value={rows} onChange={(e) => setRows(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="is-fmt">{t('image_splitter.format_label')}</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger id="is-fmt" data-testid="is-fmt"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="png">PNG</SelectItem><SelectItem value="jpg">JPG</SelectItem><SelectItem value="webp">WebP</SelectItem></SelectContent>
              </Select></div>
          </div>
          <Button onClick={run} disabled={!image} size="lg" className="gap-2" data-testid="is-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {tiles.length > 0 ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="mb-3 text-sm text-muted-foreground">{t('image_splitter.tile_count', { n: tiles.length })}</p>
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }} data-testid="is-grid">
              {tiles.map((tile) => (
                <a key={tile.index} href={tile.data_url} download={`tile-${tile.row}-${tile.col}.${format}`} className="group block rounded-md border bg-card overflow-hidden" data-testid={`is-tile-${tile.index}`}>
                  <img src={tile.data_url} alt="" className="block w-full" />
                  <span className="flex items-center justify-between gap-1 px-2 py-1 text-xs">
                    <span>{tile.row}, {tile.col}</span>
                    <Download className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                </a>
              ))}
            </div>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
