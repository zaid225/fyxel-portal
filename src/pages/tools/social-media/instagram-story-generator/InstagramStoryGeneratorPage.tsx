// Instagram Story Generator (social_media.instagram_story_generator).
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

export interface InstagramStoryGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramStoryGeneratorPage({ category, tool }: InstagramStoryGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', dataUrl: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [title, setTitle] = useState('New post live now');
  const [subtitle, setSubtitle] = useState('Tap the link in bio.');
  const [footer, setFooter] = useState('@nexvert');
  const [bg, setBg] = useState('#7c3aed');
  const [fg, setFg] = useState('#ffffff');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!title) return;
    setState({ ...I, status: 'running' });
    const r = await socialMediaRunner.run({ toolId: 'social_media.instagram_story_generator', toolSlug: slug, inputs: { title, subtitle, footer, bg, fg } });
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
          <div className="space-y-2"><Label htmlFor="isg-title">{t('instagram_story_generator.title_label')}</Label>
            <Input id="isg-title" data-testid="isg-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2"><Label htmlFor="isg-subtitle">{t('instagram_story_generator.subtitle_label')}</Label>
            <Textarea id="isg-subtitle" data-testid="isg-subtitle" rows={2} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="isg-footer">{t('instagram_story_generator.footer_label')}</Label><Input id="isg-footer" data-testid="isg-footer" type="text" value={footer} onChange={(e) => setFooter(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="isg-bg">{t('instagram_story_generator.bg_label')}</Label><ColorInput id="isg-bg" data-testid="isg-bg" value={bg} onChange={setBg} /></div>
            <div className="space-y-2"><Label htmlFor="isg-fg">{t('instagram_story_generator.fg_label')}</Label><ColorInput id="isg-fg" data-testid="isg-fg" value={fg} onChange={setFg} /></div>
          </div>
          <Button onClick={run} disabled={!title || state.status === 'running'} size="lg" className="gap-2" data-testid="isg-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="isg-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.dataUrl ? (
            <>
              <img src={state.dataUrl} alt="instagram story" data-testid="isg-preview" className="mx-auto max-h-[600px] rounded-md border" />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button asChild variant="outline" size="sm" className="gap-2"><a href={state.dataUrl} download="instagram-story.png" data-testid="isg-download"><Download className="h-4 w-4" />{t('instagram_story_generator.download_cta')}</a></Button>
                <span className="text-xs text-muted-foreground">1080 × 1920 PNG</span>
              </div>
            </>
          ) : <p className="text-sm text-muted-foreground" data-testid="isg-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
