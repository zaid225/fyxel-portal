// Tweet Generator page (social_media.tweet_generator).
//
// Two modes (mirrors linkedin_post_generator / instagram_story_generator):
//   • "Write with AI"  — AiPromptShell → the tweet-writing prompt.
//   • "Tweet mockup"   — a pixel-faithful X/Twitter tweet card (avatar, name +
//                        verified tick, @handle, body, reply/retweet/like/view
//                        counts) rendered live and downloadable as a PNG.
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Download, Sparkles, Palette, MessageCircle, Repeat2, Heart, BarChart3, Share, BadgeCheck,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TweetGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TweetGeneratorPage({ category, tool }: TweetGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body slug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

/** Compact count formatter (1234 → 1.2K). */
function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return String(n);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<'write' | 'mockup'>('write');
  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="group" aria-label={t('tweet_generator.mode_aria', { defaultValue: 'Choose mode' })}>
        <Button type="button" variant={mode === 'write' ? 'default' : 'outline'} className="gap-2"
          onClick={() => setMode('write')} aria-pressed={mode === 'write'} data-testid="tg-mode-write">
          <Sparkles className="h-4 w-4" />{t('tweet_generator.mode_write', { defaultValue: 'Write with AI' })}
        </Button>
        <Button type="button" variant={mode === 'mockup' ? 'default' : 'outline'} className="gap-2"
          onClick={() => setMode('mockup')} aria-pressed={mode === 'mockup'} data-testid="tg-mode-mockup">
          <Palette className="h-4 w-4" />{t('tweet_generator.mode_mockup', { defaultValue: 'Tweet mockup' })}
        </Button>
      </div>

      {mode === 'write' ? (
        <AiPromptShell
          toolId="social_media.tweet_generator"
          toolFullSlug={slug}
          testidPrefix="tg-ai"
          inputLabel={t('tweet_generator.topic_label', { defaultValue: 'What should the tweet be about?' })}
          inputPlaceholder={t('tweet_generator.topic_placeholder', { defaultValue: 'e.g. a hot take on remote work, announcing my side project, a lesson I learned shipping fast…' })}
          inputHelp={t('tweet_generator.topic_help', { defaultValue: 'The AI writes one punchy tweet under 280 characters. Paste it into the Tweet mockup to screenshot.' })}
          inputRows={4}
        />
      ) : (
        <Mockup t={t} />
      )}
    </div>
  );
}

function Mockup({ t }: { t: ReturnType<typeof useTranslation>['t'] }) {
  const [name, setName] = useState('Fyxel');
  const [handle, setHandle] = useState('fyxel');
  const [verified, setVerified] = useState(true);
  const [body, setBody] = useState('Just shipped something I’m genuinely proud of. Small team, no funding, real users. Building in public still works. \u{1F680}');
  const [time, setTime] = useState('2:14 PM · Jul 23, 2026');
  const [avatar, setAvatar] = useState('');
  const [replies, setReplies] = useState('128');
  const [retweets, setRetweets] = useState('342');
  const [likes, setLikes] = useState('2600');
  const [views, setViews] = useState('84000');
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
      const canvas = await html2canvas(previewRef.current, { backgroundColor: '#ffffff', useCORS: true, scale: 2, logging: false });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `tweet-${(handle || 'tweet').toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('tweet_generator.controls_heading', { defaultValue: 'Tweet content' })}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="tg-body" className="text-xs">{t('tweet_generator.body_label', { defaultValue: 'Tweet text' })}</Label>
            <Textarea id="tg-body" data-testid="tg-body" rows={4} value={body} onChange={(e) => setBody(e.target.value)} className="resize-y" />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="tg-name" className="text-xs">{t('tweet_generator.name_label', { defaultValue: 'Display name' })}</Label>
              <Input id="tg-name" data-testid="tg-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tg-handle" className="text-xs">{t('tweet_generator.handle_label', { defaultValue: 'Handle (no @)' })}</Label>
              <Input id="tg-handle" data-testid="tg-handle" value={handle} onChange={(e) => setHandle(e.target.value.replace(/^@/, ''))} /></div>
            <div className="space-y-1.5"><Label htmlFor="tg-avatar" className="text-xs">{t('tweet_generator.avatar_label', { defaultValue: 'Profile photo' })}</Label>
              <Input id="tg-avatar" data-testid="tg-avatar" type="file" accept="image/*" onChange={onAvatar} /></div>
          </div>
          <div className="flex items-center gap-3">
            <Switch id="tg-verified" data-testid="tg-verified" checked={verified} onCheckedChange={setVerified} />
            <Label htmlFor="tg-verified" className="text-xs">{t('tweet_generator.verified_label', { defaultValue: 'Verified badge' })}</Label>
          </div>
          <div className="space-y-1.5"><Label htmlFor="tg-time" className="text-xs">{t('tweet_generator.time_label', { defaultValue: 'Timestamp' })}</Label>
            <Input id="tg-time" data-testid="tg-time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-1.5"><Label htmlFor="tg-replies" className="text-xs">{t('tweet_generator.replies_label', { defaultValue: 'Replies' })}</Label>
              <Input id="tg-replies" data-testid="tg-replies" type="number" min={0} value={replies} onChange={(e) => setReplies(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tg-retweets" className="text-xs">{t('tweet_generator.retweets_label', { defaultValue: 'Reposts' })}</Label>
              <Input id="tg-retweets" data-testid="tg-retweets" type="number" min={0} value={retweets} onChange={(e) => setRetweets(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tg-likes" className="text-xs">{t('tweet_generator.likes_label', { defaultValue: 'Likes' })}</Label>
              <Input id="tg-likes" data-testid="tg-likes" type="number" min={0} value={likes} onChange={(e) => setLikes(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tg-views" className="text-xs">{t('tweet_generator.views_label', { defaultValue: 'Views' })}</Label>
              <Input id="tg-views" data-testid="tg-views" type="number" min={0} value={views} onChange={(e) => setViews(e.target.value)} /></div>
          </div>
          <Button onClick={download} disabled={downloading} size="lg" className="gap-2" data-testid="tg-download">
            <Download className="h-4 w-4" />{downloading ? t('tweet_generator.preparing', { defaultValue: 'Preparing…' }) : t('tweet_generator.download_cta', { defaultValue: 'Download PNG' })}
          </Button>
        </CardContent>
      </Card>

      {/* ── Live X/Twitter tweet card ── */}
      <div className="flex justify-center">
        <div
          ref={previewRef}
          data-testid="tg-preview"
          className="w-[500px] max-w-full rounded-2xl border border-[#eff3f4] bg-white p-4 text-[#0f1419] font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif]"
        >
          <div className="flex gap-3">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#1d9bf0] to-[#0c7abf]">
              {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-lg font-bold text-white">{(name || '?').charAt(0).toUpperCase()}</div>}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1 text-[15px] leading-tight">
                <span className="font-bold">{name}</span>
                {verified ? <BadgeCheck className="h-[18px] w-[18px] fill-[#1d9bf0] text-white" /> : null}
                <span className="text-[#536471]">@{handle}</span>
                <span className="text-[#536471]">· {time.split('·')[0]?.trim() || time}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-snug">{body}</p>
              <div className="mt-2 text-[13px] text-[#536471]">{time}</div>
              <div className="mt-3 flex max-w-[440px] items-center justify-between text-[13px] text-[#536471]">
                <span className="flex items-center gap-1"><MessageCircle className="h-[18px] w-[18px]" />{fmt(Number(replies) || 0)}</span>
                <span className="flex items-center gap-1"><Repeat2 className="h-[18px] w-[18px]" />{fmt(Number(retweets) || 0)}</span>
                <span className="flex items-center gap-1"><Heart className="h-[18px] w-[18px]" />{fmt(Number(likes) || 0)}</span>
                <span className="flex items-center gap-1"><BarChart3 className="h-[18px] w-[18px]" />{fmt(Number(views) || 0)}</span>
                <Share className="h-[18px] w-[18px]" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
