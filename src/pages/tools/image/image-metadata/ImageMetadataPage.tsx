// Image Metadata (image.image_metadata) — wraps the same EXIF/XMP/IPTC
// reader as image.exif_viewer with a distinct tool slug for SEO surface.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Groups { exif?: Record<string, string | number>; iptc?: Record<string, string | number>; xmp?: Record<string, string | number>; gps?: Record<string, string | number>; file?: Record<string, string | number>; }

export interface ImageMetadataPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageMetadataPage({ category, tool }: ImageMetadataPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [groups, setGroups] = useState<Groups | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    if (!image) return;
    setErr(null);
    const r = await imageCanvasRunner.run({ toolId: 'image.image_metadata', toolSlug: slug, inputs: { image } });
    if (r.ok) setGroups(r.outputs as Groups); else { setGroups(null); setErr(r.errorMessage); }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="im-img" label={t('image_metadata.image_label')} />
          <Button onClick={run} disabled={!image} size="lg" className="gap-2" data-testid="im-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {groups ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            {(['file', 'exif', 'iptc', 'xmp', 'gps'] as const).map((g) => {
              const block = groups[g];
              if (!block || Object.keys(block).length === 0) return null;
              return (
                <div key={g} className="mb-4">
                  <h3 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{g}</h3>
                  <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2" data-testid={`im-${g}`}>
                    {Object.entries(block).map(([k, v]) => (
                      <div key={k} className="rounded-md border bg-muted/10 px-3 py-1.5 text-xs font-mono">
                        <span className="text-muted-foreground">{k}:</span> {String(v)}
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
