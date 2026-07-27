// YouTube Thumbnail Grabber (social_media.youtube_thumbnail_grabber).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SIZES = ['maxres', 'hq', 'mq', 'sd', 'default'] as const;

export interface YoutubeThumbnailGrabberPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeThumbnailGrabberPage({ category, tool }: YoutubeThumbnailGrabberPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; thumbnails: Record<string, string> | null; videoId: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', thumbnails: null, videoId: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await socialMediaRunner.run({ toolId: 'social_media.youtube_thumbnail_grabber', toolSlug: slug, inputs: { url } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', thumbnails: o.thumbnails && typeof o.thumbnails === 'object' ? o.thumbnails as Record<string, string> : null, videoId: typeof o.video_id === 'string' ? o.video_id : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  async function copy(s: string) { try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ytg-url">{t('youtube_thumbnail_grabber.url_label')}</Label>
            <Input id="ytg-url" data-testid="ytg-url" type="text" value={url} onChange={(e) => setUrl(e.target.value)} className="font-mono" />
            <p className="text-xs text-muted-foreground">{t('youtube_thumbnail_grabber.help')}</p>
          </div>
          <Button onClick={run} disabled={!url || state.status === 'running'} size="lg" className="gap-2" data-testid="ytg-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ytg-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.thumbnails ? (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground" data-testid="ytg-video-id">{t('youtube_thumbnail_grabber.video_id_label', { defaultValue: 'Video ID:' })} <span className="font-mono">{state.videoId}</span></p>
              <div className="grid gap-3 sm:grid-cols-2" data-testid="ytg-thumbnails">
                {SIZES.map((size) => {
                  const u = state.thumbnails![size];
                  if (!u) return null;
                  return (
                    <div key={size} className="rounded-md border overflow-hidden bg-muted/20">
                      <img src={u} alt={size} loading="lazy" className="w-full aspect-video object-cover bg-muted" data-testid={`ytg-thumb-${size}`} />
                      <div className="p-2 flex items-center justify-between text-xs">
                        <span className="font-mono uppercase">{size}</span>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="sm" onClick={() => copy(u)} aria-label={`copy ${size} URL`} className="h-6 w-6 p-0"><Copy className="h-3 w-3" /></Button>
                          <Button asChild variant="ghost" size="sm" className="h-6 w-6 p-0"><a href={u} download={`yt-${state.videoId}-${size}.jpg`} aria-label={`download ${size}`}><Download className="h-3 w-3" /></a></Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : <p className="text-sm text-muted-foreground" data-testid="ytg-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
