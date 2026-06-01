// Instagram Post Generator (social_media.instagram_post_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramPostGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramPostGeneratorPage({ category, tool }: InstagramPostGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('Ship faster, ship better');
  const [subtitle, setSubtitle] = useState('Free converter tools for files, text, code, and color.');
  const [footer, setFooter] = useState('@nexvert');
  const [bg, setBg] = useState('#3b82f6');
  const [fg, setFg] = useState('#ffffff');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!title) return;
    setState({ ...I, status: 'running' });
    const r = await socialMediaRunner.run({ toolId: 'social_media.instagram_post_generator', toolSlug: slug, inputs: { title, subtitle, footer, bg, fg } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: typeof o.png_data_url === 'string' ? o.png_data_url : null, ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="ipg-title">{t('instagram_post_generator.title_label')}</Label>
            <Input id="ipg-title" data-testid="ipg-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2"><Label htmlFor="ipg-subtitle">{t('instagram_post_generator.subtitle_label')}</Label>
            <Textarea id="ipg-subtitle" data-testid="ipg-subtitle" rows={2} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="ipg-footer">{t('instagram_post_generator.footer_label')}</Label><Input id="ipg-footer" data-testid="ipg-footer" type="text" value={footer} onChange={(e) => setFooter(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="ipg-bg">{t('instagram_post_generator.bg_label')}</Label><ColorInput id="ipg-bg" data-testid="ipg-bg" value={bg} onChange={setBg} /></div>
            <div className="space-y-2"><Label htmlFor="ipg-fg">{t('instagram_post_generator.fg_label')}</Label><ColorInput id="ipg-fg" data-testid="ipg-fg" value={fg} onChange={setFg} /></div>
          </div>
          <Button onClick={run} disabled={!title || state.status === 'running'} size="lg" className="gap-2" data-testid="ipg-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="ipg-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="instagram post" data-testid="ipg-preview" className="mx-auto max-w-md w-full rounded-md border" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="instagram-post.png" data-testid="ipg-download"><Download className="h-4 w-4" />{t('instagram_post_generator.download_cta')}</a></Button>
                <span className="text-xs text-muted-foreground">1080 × 1080 PNG</span>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="ipg-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
