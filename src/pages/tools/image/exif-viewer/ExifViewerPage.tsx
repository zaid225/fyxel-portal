// EXIF Viewer (image.exif_viewer).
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

export interface ExifViewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ExifViewerPage({ category, tool }: ExifViewerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface Groups { exif?: Record<string, string | number>; iptc?: Record<string, string | number>; xmp?: Record<string, string | number>; gps?: Record<string, string | number>; file?: Record<string, string | number>; }
interface S { status: 'idle' | 'running' | 'success' | 'error'; groups: Groups | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', groups: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [image, setImage] = useState('');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!image) return;
    setState({ ...I, status: 'running' });
    const r = await imageCanvasRunner.run({ toolId: 'image.exif_viewer', toolSlug: slug, inputs: { image } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', groups: o as Groups, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const GROUPS = [
    ['exif', t('exif_viewer.group_exif')],
    ['iptc', t('exif_viewer.group_iptc')],
    ['xmp', t('exif_viewer.group_xmp')],
    ['gps', t('exif_viewer.group_gps')],
    ['file', t('exif_viewer.group_file')],
  ] as const;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <ImageInput value={image} onChange={setImage} testidPrefix="exif" label={t('exif_viewer.image_label')} />
          <p className="text-xs text-muted-foreground">{t('exif_viewer.help')}</p>
          <Button onClick={run} disabled={!image || state.status === 'running'} size="lg" className="gap-2" data-testid="exif-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="exif-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' && state.groups ? (
        <>
          {GROUPS.map(([key, label]) => {
            const g = state.groups![key as keyof Groups] ?? {};
            const entries = Object.entries(g);
            if (entries.length === 0) return null;
            return (
              <Card key={key} data-testid={`exif-group-${key}`}>
                <CardHeader><CardTitle className="text-base">{label}</CardTitle></CardHeader>
                <CardContent>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    {entries.map(([k, v]) => (
                      <div key={k} className="rounded-md border bg-muted/20 px-3 py-2">
                        <dt className="text-xs uppercase text-muted-foreground">{k}</dt>
                        <dd className="font-mono text-sm break-all" data-testid={`exif-${key}-${k}`}>{String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            );
          })}
          {state.ms !== null ? <p className="text-xs text-muted-foreground" data-testid="exif-duration">{t('shell.duration_ms', { ms: Math.round(state.ms) })}</p> : null}
        </>
      ) : state.status !== 'success' ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent><p className="text-sm text-muted-foreground" data-testid="exif-placeholder">{t('shell.output_placeholder')}</p></CardContent></Card>
      ) : null}
    </div>
  );
}
