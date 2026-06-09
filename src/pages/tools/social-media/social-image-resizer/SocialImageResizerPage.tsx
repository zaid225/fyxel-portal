// Social Image Resizer (social_media.social_image_resizer).
//
// Lists social platform image specs and offers one-click resize for an
// uploaded image — using the image-canvas-runner.image_resize handler.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ImageInput } from '@/components/tools/ImageInput';
import { imageCanvasRunner } from '@/lib/runners/image-canvas-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Preset { platform: string; aspect: string; width: number; height: number; }
const PRESETS: Preset[] = [
  { platform: 'Instagram Post', aspect: '1:1', width: 1080, height: 1080 },
  { platform: 'Instagram Portrait', aspect: '4:5', width: 1080, height: 1350 },
  { platform: 'Instagram Story', aspect: '9:16', width: 1080, height: 1920 },
  { platform: 'Twitter / X', aspect: '16:9', width: 1200, height: 675 },
  { platform: 'Facebook Post', aspect: '1.91:1', width: 1200, height: 630 },
  { platform: 'LinkedIn Post', aspect: '1.91:1', width: 1200, height: 627 },
  { platform: 'YouTube Thumbnail', aspect: '16:9', width: 1280, height: 720 },
  { platform: 'TikTok / Reel', aspect: '9:16', width: 1080, height: 1920 },
  { platform: 'Pinterest Pin', aspect: '2:3', width: 1000, height: 1500 },
];

export interface SocialImageResizerPageProps { category: PublicCategory; tool: PublicTool; }
export default function SocialImageResizerPage({ category, tool }: SocialImageResizerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [results, setResults] = useState<Record<string, string>>({});
  const [running, setRunning] = useState<string | null>(null);
  async function resize(preset: Preset) {
    if (!image) return;
    setRunning(preset.platform);
    const r = await imageCanvasRunner.run({
      toolId: 'image.image_resize', toolSlug: slug,
      inputs: { image, width: preset.width, height: preset.height, format: 'png' },
    });
    setRunning(null);
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      if (typeof o.data_url === 'string') setResults((prev) => ({ ...prev, [preset.platform]: o.data_url as string }));
    }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={(v) => { setImage(v); setResults({}); }} testidPrefix="sir" label={t('social_image_resizer.image_label')} />
          <p className="text-xs text-muted-foreground">{t('social_image_resizer.help')}</p>
        </CardContent></Card>
      <Card><CardHeader><CardTitle className="text-lg">{t('social_image_resizer.presets_heading')}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3" data-testid="sir-presets">
            {PRESETS.map((p) => (
              <div key={p.platform} className="rounded-md border bg-muted/10 p-3 space-y-2" data-testid={`sir-preset-${p.width}x${p.height}`}>
                <div className="space-y-0.5">
                  <div className="font-medium text-sm">{p.platform}</div>
                  <div className="text-xs text-muted-foreground font-mono">{p.aspect} · {p.width}×{p.height}</div>
                </div>
                {results[p.platform] ? (
                  <>
                    <img src={results[p.platform]} alt={p.platform} className="w-full rounded border bg-muted/30 aspect-video object-cover" />
                    <Button asChild variant="outline" size="sm" className="gap-1 w-full">
                      <a href={results[p.platform]} download={`${p.platform.toLowerCase().replace(/\s+/g, '-')}.png`}><Download className="h-3 w-3" />PNG</a>
                    </Button>
                  </>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => resize(p)} disabled={!image || running === p.platform} className="w-full">
                    {running === p.platform ? t('shell.running_cta') : t('social_image_resizer.resize_cta')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </CardContent></Card>
    </div>
  );
}
