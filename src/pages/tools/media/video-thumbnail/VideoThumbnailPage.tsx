// Video Thumbnail (media.video_thumbnail).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { VideoInput } from '@/components/tools/VideoInput';
import { mediaClientRunner } from '@/lib/runners/media-client-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const WIDTHS = [160, 320, 480, 640] as const;

export interface VideoThumbnailPageProps { category: PublicCategory; tool: PublicTool; }
export default function VideoThumbnailPage({ category, tool }: VideoThumbnailPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [video, setVideo] = useState('');
  const [time, setTime] = useState('1');
  const [width, setWidth] = useState<number>(320);
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!video) return;
    setState({ ...I, status: 'running' });
    const r = await mediaClientRunner.run({ toolId: 'media.video_thumbnail', toolSlug: slug, inputs: { video, time: Number(time) || 0, width } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.data_url === 'string' ? o.data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <VideoInput value={video} onChange={setVideo} testidPrefix="vth" label={t('video_thumbnail.video_label')} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="vth-time">{t('video_thumbnail.time_label')}</Label>
              <Input id="vth-time" data-testid="vth-time" type="number" min={0} step={0.1} value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vth-width">{t('video_thumbnail.width_label')}</Label>
              <Select value={String(width)} onValueChange={(v) => setWidth(Number(v))}>
                <SelectTrigger id="vth-width" data-testid="vth-width"><SelectValue /></SelectTrigger>
                <SelectContent>{WIDTHS.map((w) => <SelectItem key={w} value={String(w)}>{w}px</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Button onClick={run} disabled={!video || state.status === 'running'} size="lg" className="gap-2" data-testid="vth-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="vth-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt={t('video_thumbnail.output_alt')} data-testid="vth-preview" className="mx-auto max-h-96 rounded-md border bg-muted/20" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="thumbnail.jpg" data-testid="vth-download"><Download className="h-4 w-4" />{t('shell.download_cta', { defaultValue: 'Download' })}</a></Button>
                {state.ms !== null ? <span className="text-xs text-muted-foreground" data-testid="vth-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</span> : null}
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="vth-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
