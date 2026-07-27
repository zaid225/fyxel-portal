// Instagram Story Generator (social_media.instagram_story_generator).
//
// Two modes (mirrors the LinkedIn post generator's Write/Mockup pattern):
//   • "Write with AI"  — AiPromptShell → the story-copy prompt (3 lines).
//   • "Story mockup"   — a pixel-faithful Instagram Story UI (progress bars,
//                        gradient-ring avatar header, centered copy, action bar)
//                        rendered live and downloadable as a 1080×1920 PNG.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Sparkles, Palette, Heart, Send, MoreHorizontal, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramStoryGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramStoryGeneratorPage({ category, tool }: InstagramStoryGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

// Instagram-flavoured gradient presets for the story background.
const GRADIENTS: Record<string, string> = {
  sunset: 'linear-gradient(135deg,#feda75 0%,#fa7e1e 30%,#d62976 60%,#962fbf 100%)',
  purple: 'linear-gradient(135deg,#7c3aed 0%,#4f1d96 100%)',
  ocean: 'linear-gradient(135deg,#2af598 0%,#009efd 100%)',
  ember: 'linear-gradient(135deg,#ff512f 0%,#dd2476 100%)',
  night: 'linear-gradient(135deg,#232526 0%,#414345 100%)',
};

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<'write' | 'mockup'>('write');
  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="group" aria-label={t('instagram_story_generator.mode_aria', { defaultValue: 'Choose mode' })}>
        <Button
          type="button"
          variant={mode === 'write' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() => setMode('write')}
          aria-pressed={mode === 'write'}
          data-testid="isg-mode-write"
        >
          <Sparkles className="h-4 w-4" />{t('instagram_story_generator.mode_write', { defaultValue: 'Write with AI' })}
        </Button>
        <Button
          type="button"
          variant={mode === 'mockup' ? 'default' : 'outline'}
          className="gap-2"
          onClick={() => setMode('mockup')}
          aria-pressed={mode === 'mockup'}
          data-testid="isg-mode-mockup"
        >
          <Palette className="h-4 w-4" />{t('instagram_story_generator.mode_mockup', { defaultValue: 'Story mockup' })}
        </Button>
      </div>

      {mode === 'write' ? (
        <AiPromptShell
          toolId="social_media.instagram_story_generator"
          toolFullSlug={slug}
          testidPrefix="isg-ai"
          inputLabel={t('instagram_story_generator.topic_label', { defaultValue: 'What is the story about?' })}
          inputPlaceholder={t('instagram_story_generator.topic_placeholder', { defaultValue: 'e.g. a flash sale on my new candle line, a product launch, a poll asking followers to vote…' })}
          inputHelp={t('instagram_story_generator.topic_help', { defaultValue: 'The AI writes a hook headline, a supporting line, and a call-to-action — paste them into the Story mockup.' })}
          inputRows={4}
        />
      ) : (
        <Mockup t={t} />
      )}
    </div>
  );
}

function Mockup({ t }: { t: ReturnType<typeof useTranslation>['t'] }) {
  const [headline, setHeadline] = useState('New drop is live');
  const [subtext, setSubtext] = useState('Limited stock — today only.');
  const [cta, setCta] = useState('Tap the link in bio');
  const [username, setUsername] = useState('fyxel');
  const [time, setTime] = useState('2h');
  const [avatar, setAvatar] = useState('');
  const [grad, setGrad] = useState<keyof typeof GRADIENTS>('sunset');
  const previewRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  function onAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setAvatar(typeof reader.result === 'string' ? reader.result : '');
    reader.readAsDataURL(file);
  }

  async function download() {
    if (!previewRef.current) return;
    setDownloading(true);
    try {
      const mod = await import('html2canvas-pro');
      const html2canvas = mod.default;
      // Preview is 288px wide; scale ~3.75 → ~1080px (native story width).
      const canvas = await html2canvas(previewRef.current, { backgroundColor: null, useCORS: true, scale: 1080 / 288, logging: false });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `instagram-story-${(username || 'story').toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('instagram_story_generator.controls_heading', { defaultValue: 'Story content' })}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="isg-headline" className="text-xs">{t('instagram_story_generator.headline_label', { defaultValue: 'Headline' })}</Label>
            <Input id="isg-headline" data-testid="isg-headline" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={60} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="isg-subtext" className="text-xs">{t('instagram_story_generator.subtext_label', { defaultValue: 'Supporting line' })}</Label>
            <Input id="isg-subtext" data-testid="isg-subtext" value={subtext} onChange={(e) => setSubtext(e.target.value)} maxLength={100} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="isg-cta" className="text-xs">{t('instagram_story_generator.cta_label', { defaultValue: 'Call to action' })}</Label>
            <Input id="isg-cta" data-testid="isg-cta" value={cta} onChange={(e) => setCta(e.target.value)} maxLength={40} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="isg-username" className="text-xs">{t('instagram_story_generator.username_label', { defaultValue: 'Username' })}</Label>
              <Input id="isg-username" data-testid="isg-username" value={username} onChange={(e) => setUsername(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="isg-time" className="text-xs">{t('instagram_story_generator.time_label', { defaultValue: 'Time' })}</Label>
              <Input id="isg-time" data-testid="isg-time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="isg-avatar" className="text-xs">{t('instagram_story_generator.avatar_label', { defaultValue: 'Profile photo' })}</Label>
              <Input id="isg-avatar" data-testid="isg-avatar" type="file" accept="image/*" onChange={onAvatar} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">{t('instagram_story_generator.background_label', { defaultValue: 'Background' })}</Label>
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('instagram_story_generator.background_label', { defaultValue: 'Background' })}>
              {(Object.keys(GRADIENTS) as Array<keyof typeof GRADIENTS>).map((g) => (
                <button
                  key={g}
                  type="button"
                  data-testid={`isg-grad-${g}`}
                  aria-pressed={grad === g}
                  onClick={() => setGrad(g)}
                  className={`h-9 w-9 rounded-full ring-offset-2 ring-offset-background transition ${grad === g ? 'ring-2 ring-foreground' : ''}`}
                  style={{ backgroundImage: GRADIENTS[g] }}
                />
              ))}
            </div>
          </div>
          <Button onClick={download} disabled={downloading} size="lg" className="gap-2" data-testid="isg-download">
            <Download className="h-4 w-4" />{downloading ? t('instagram_story_generator.preparing', { defaultValue: 'Preparing…' }) : t('instagram_story_generator.download_cta', { defaultValue: 'Download PNG' })}
          </Button>
        </CardContent>
      </Card>

      {/* ── Live Instagram Story UI preview (9:16) ── */}
      <div className="flex justify-center">
        <div
          ref={previewRef}
          data-testid="isg-preview"
          className="relative aspect-[9/16] w-[288px] overflow-hidden rounded-[28px] font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] text-white shadow-xl"
          style={{ backgroundImage: GRADIENTS[grad] }}
        >
          {/* progress segments */}
          <div className="absolute inset-x-0 top-0 z-10 flex gap-1 px-3 pt-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/40">
                <div className="h-full rounded-full bg-white" style={{ width: i === 0 ? '100%' : '0%' }} />
              </div>
            ))}
          </div>
          {/* header */}
          <div className="absolute inset-x-0 top-3 z-10 flex items-center gap-2 px-3 pt-3">
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-[#feda75] via-[#d62976] to-[#962fbf] p-[2px]">
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-black/60 text-[11px] font-bold">
                {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : (username || '?').charAt(0).toUpperCase()}
              </div>
            </div>
            <span className="text-[13px] font-semibold [text-shadow:0_1px_2px_rgba(0,0,0,0.4)]">{username}</span>
            <span className="text-[12px] text-white/70">{time}</span>
            <div className="ml-auto flex items-center gap-3">
              <MoreHorizontal className="h-5 w-5" />
              <X className="h-5 w-5" />
            </div>
          </div>
          {/* content */}
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <h2 className="text-[26px] font-extrabold leading-tight [text-shadow:0_2px_8px_rgba(0,0,0,0.35)]">{headline}</h2>
            {subtext ? <p className="mt-3 text-[15px] font-medium [text-shadow:0_1px_4px_rgba(0,0,0,0.35)]">{subtext}</p> : null}
            {cta ? <div className="mt-6 rounded-full bg-white px-5 py-2 text-[14px] font-bold text-black shadow-lg">{cta}</div> : null}
          </div>
          {/* action bar */}
          <div className="absolute inset-x-0 bottom-0 z-10 flex items-center gap-3 p-3">
            <div className="flex-1 rounded-full border border-white/60 px-4 py-2 text-[13px] text-white/80">
              {t('instagram_story_generator.send_message', { defaultValue: 'Send message' })}
            </div>
            <Heart className="h-6 w-6" />
            <Send className="h-6 w-6" />
          </div>
        </div>
      </div>
    </div>
  );
}
