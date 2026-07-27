// LinkedIn Post Generator (social_media.linkedin_post_generator).
//
// Live LinkedIn feed-card preview. Pixel-faithful to the actual LinkedIn
// post layout: profile header (avatar / name / headline / time / earth icon),
// post text with @mention + #hashtag highlighting, optional image,
// reaction count, comment count, and the four bottom action buttons (Like,
// Comment, Repost, Send). Users can download the preview as PNG.
import { useState, useRef, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, ThumbsUp, MessageSquare, Repeat2, Send, Globe2, MoreHorizontal } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Sparkles, Palette } from 'lucide-react';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface LinkedinPostGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function LinkedinPostGeneratorPage({ category, tool }: LinkedinPostGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body slug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

// Two complementary modes: an AI writer (topic → LinkedIn post text) and the
// pixel-faithful mockup builder. The AI writer is the default ("ai_mode" intent);
// the mockup stays one click away so neither capability is lost.
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [mode, setMode] = useState<'write' | 'mockup'>('write');
  return (
    <div className="space-y-4">
      <div className="flex gap-2" role="group" aria-label={t('linkedin_post_generator.mode_aria', { defaultValue: 'Choose mode' })}>
        <Button
          type="button"
          variant={mode === 'write' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setMode('write')}
          aria-pressed={mode === 'write'}
          className="gap-1.5"
          data-testid="lpg-mode-write"
        >
          <Sparkles className="h-4 w-4" />{t('linkedin_post_generator.mode_write', { defaultValue: 'Write with AI' })}
        </Button>
        <Button
          type="button"
          variant={mode === 'mockup' ? 'default' : 'outline'}
          size="sm"
          onClick={() => setMode('mockup')}
          aria-pressed={mode === 'mockup'}
          className="gap-1.5"
          data-testid="lpg-mode-mockup"
        >
          <Palette className="h-4 w-4" />{t('linkedin_post_generator.mode_mockup', { defaultValue: 'Post mockup' })}
        </Button>
      </div>
      {mode === 'write' ? (
        <AiPromptShell
          toolId="social_media.linkedin_post_generator"
          toolFullSlug={slug}
          testidPrefix="lpg-ai"
          inputLabel={t('linkedin_post_generator.topic_label', { defaultValue: 'What should the post be about?' })}
          inputPlaceholder={t('linkedin_post_generator.topic_placeholder', { defaultValue: 'e.g. lessons from shipping my first SaaS, a hiring announcement, a hot take on remote work…' })}
          inputHelp={t('linkedin_post_generator.topic_help', { defaultValue: 'Describe the topic, angle, and any key points — the AI writes a scroll-stopping post.' })}
          inputRows={5}
        />
      ) : (
        <PostMockup />
      )}
    </div>
  );
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function fmt(n: number): string {
  if (n < 1000) return n.toLocaleString('en-US');
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return `${Math.round(n / 1000)}K`;
}

function PostMockup() {
  const { t } = useTranslation('tools');
  const [name, setName] = useState('Avery Chen');
  const [headline, setHeadline] = useState('Founder · Building open-source dev tools · ex-Stripe');
  const [timeAgo, setTimeAgo] = useState('3h');
  const [avatar, setAvatar] = useState('');
  const [image, setImage] = useState('');
  const [text, setText] = useState('We shipped a thing today.\n\nFor years I watched engineers paste API keys into half-trusted sites just to base64-decode something. So we built Fyxel — every tool runs in your browser, your data never leaves the page, and the entire catalog is free.\n\nIf you\'ve ever quietly winced at "Free online JSON formatter (we promise we won\'t log it)" — this is for you.\n\n#buildinpublic #devtools #opensource');
  const [reactions, setReactions] = useState('847');
  const [comments, setComments] = useState('63');
  const [reposts, setReposts] = useState('41');
  const previewRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  async function onAvatar(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setAvatar(await fileToDataUrl(f));
  }
  async function onImage(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setImage(await fileToDataUrl(f));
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
      a.download = `linkedin-${(name || 'post').toLowerCase().replace(/\s+/g, '-')}.png`;
      document.body.appendChild(a); a.click(); a.remove();
    } finally { setDownloading(false); }
  }

  // Highlight mentions / hashtags + preserve line breaks
  const textParts = text.split(/(\s+)/).map((part, i) => {
    if (part.startsWith('#') || part.startsWith('@')) return <span key={i} className="text-[#0a66c2] hover:underline">{part}</span>;
    return part;
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('linkedin_post_generator.controls_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="lpg-name" className="text-xs">{t('linkedin_post_generator.name_label')}</Label>
                <Input id="lpg-name" data-testid="lpg-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="lpg-time" className="text-xs">{t('linkedin_post_generator.time_label')}</Label>
                <Input id="lpg-time" data-testid="lpg-time" value={timeAgo} onChange={(e) => setTimeAgo(e.target.value)} placeholder="3h, 1d, 2w" /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="lpg-headline" className="text-xs">{t('linkedin_post_generator.headline_label')}</Label>
                <Input id="lpg-headline" data-testid="lpg-headline" value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={220} /></div>
              <div className="space-y-1.5"><Label htmlFor="lpg-avatar" className="text-xs">{t('linkedin_post_generator.avatar_label')}</Label>
                <Input id="lpg-avatar" data-testid="lpg-avatar" type="file" accept="image/*" onChange={onAvatar} /></div>
              <div className="space-y-1.5"><Label htmlFor="lpg-image" className="text-xs">{t('linkedin_post_generator.image_label')}</Label>
                <Input id="lpg-image" data-testid="lpg-image" type="file" accept="image/*" onChange={onImage} /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lpg-text" className="text-xs">{t('linkedin_post_generator.text_label')}</Label>
              <Textarea id="lpg-text" data-testid="lpg-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} maxLength={3000} className="resize-y text-sm" />
              <p className="text-xs text-muted-foreground">{text.length} / 3000</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="lpg-r" className="text-xs">{t('linkedin_post_generator.reactions_label')}</Label>
                <Input id="lpg-r" data-testid="lpg-r" type="number" min={0} value={reactions} onChange={(e) => setReactions(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="lpg-c" className="text-xs">{t('linkedin_post_generator.comments_label')}</Label>
                <Input id="lpg-c" data-testid="lpg-c" type="number" min={0} value={comments} onChange={(e) => setComments(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="lpg-rp" className="text-xs">{t('linkedin_post_generator.reposts_label')}</Label>
                <Input id="lpg-rp" data-testid="lpg-rp" type="number" min={0} value={reposts} onChange={(e) => setReposts(e.target.value)} /></div>
            </div>
            <Button onClick={download} disabled={downloading} size="lg" className="gap-2" data-testid="lpg-download"><Download className="h-4 w-4" />{downloading ? t('linkedin_post_generator.preparing') : t('linkedin_post_generator.download_cta')}</Button>
          </CardContent>
        </Card>

        {/* Live LinkedIn preview */}
        <div className="flex justify-center">
          <div ref={previewRef} className="w-[555px] bg-white text-[rgba(0,0,0,0.9)] dark:bg-white dark:text-[rgba(0,0,0,0.9)] rounded-lg border border-[#e0dfdc] overflow-hidden font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif]" data-testid="lpg-preview">
            {/* Header */}
            <div className="flex items-start gap-2 px-4 pt-3">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-gradient-to-br from-[#0a66c2] to-[#004182]">
                {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-lg font-semibold text-white">{(name || '?').charAt(0).toUpperCase()}</div>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold leading-tight hover:text-[#0a66c2] hover:underline">{name || 'Your Name'}</p>
                <p className="line-clamp-2 text-[12px] leading-tight text-[rgba(0,0,0,0.6)]">{headline}</p>
                <p className="mt-0.5 flex items-center gap-1 text-[12px] text-[rgba(0,0,0,0.6)]">
                  <span>{timeAgo} •</span>
                  <Globe2 className="h-3 w-3" />
                </p>
              </div>
              <MoreHorizontal className="h-5 w-5 shrink-0 text-[rgba(0,0,0,0.6)]" />
            </div>

            {/* Text content */}
            <div className="px-4 pb-2 pt-2">
              <p className="whitespace-pre-wrap break-words text-[14px] leading-snug">{textParts}</p>
            </div>

            {/* Optional image */}
            {image ? (
              <div className="border-y border-[#e0dfdc]">
                <img src={image} alt="" className="block w-full" />
              </div>
            ) : null}

            {/* Reaction summary bar */}
            {(Number(reactions) > 0 || Number(comments) > 0 || Number(reposts) > 0) ? (
              <div className="flex items-center justify-between gap-2 border-b border-[#e0dfdc] px-4 py-2 text-[12px] text-[rgba(0,0,0,0.6)]">
                <div className="flex items-center gap-1">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#0a66c2]"><ThumbsUp className="h-2.5 w-2.5 fill-white text-white" /></span>
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#df704d]">❤</span>
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#f5bb5c] text-[10px]">💡</span>
                  <span className="ml-1 hover:text-[#0a66c2] hover:underline">{fmt(Number(reactions) || 0)}</span>
                </div>
                <div className="flex items-center gap-3">
                  {Number(comments) > 0 ? <span>{fmt(Number(comments))} comments</span> : null}
                  {Number(reposts) > 0 ? <span>· {fmt(Number(reposts))} reposts</span> : null}
                </div>
              </div>
            ) : null}

            {/* Action bar */}
            <div className="grid grid-cols-4 gap-1 px-2 py-1">
              <ActionButton icon={ThumbsUp} label="Like" />
              <ActionButton icon={MessageSquare} label="Comment" />
              <ActionButton icon={Repeat2} label="Repost" />
              <ActionButton icon={Send} label="Send" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ActionButton({ icon: Icon, label }: { icon: typeof ThumbsUp; label: string }) {
  return (
    <div className="flex items-center justify-center gap-1 rounded-md py-2 text-[14px] font-semibold text-[rgba(0,0,0,0.6)] hover:bg-[#f3f2ef]">
      <Icon className="h-5 w-5" />
      <span className="hidden sm:inline">{label}</span>
    </div>
  );
}
