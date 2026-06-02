// Instagram Post Generator (social_media.instagram_post_generator).
//
// Instead of generating an opaque PNG card (the old behavior), this page
// renders a faithful Instagram post preview using live React UI — profile
// header, post image, action bar, like count, caption with @mentions and
// #hashtags styled, "View all comments" stub, and timestamp. Users can
// download the preview as a PNG via html2canvas if they need to share it.
import { useState, useRef, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Heart, MessageCircle, Send, Bookmark, MoreHorizontal, Smile } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramPostGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramPostGeneratorPage({ category, tool }: InstagramPostGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body /></ToolPageShell>);
}

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

function formatCount(n: number): string {
  if (n < 1000) return n.toLocaleString('en-US');
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

function Body() {
  const { t } = useTranslation('tools');
  const [username, setUsername] = useState('nexvert');
  const [verified, setVerified] = useState(true);
  const [location, setLocation] = useState('San Francisco, CA');
  const [avatar, setAvatar] = useState('');
  const [image, setImage] = useState('');
  const [caption, setCaption] = useState('Ship faster, ship better ✨\n\nBuilding the converter platform we always wished existed — every tool free, every tool fast, every tool client-side first.\n\n#buildinpublic #saas #devtools #productdesign');
  const [likes, setLikes] = useState('2147');
  const [comments, setComments] = useState('183');
  const [timeAgo, setTimeAgo] = useState('2 HOURS AGO');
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
      const mod = await import('html2canvas');
      const html2canvas = mod.default;
      const canvas = await html2canvas(previewRef.current, { backgroundColor: '#ffffff', useCORS: true, scale: 2, logging: false });
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `instagram-${username || 'post'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloading(false);
    }
  }

  // Live HTML highlight for #hashtags and @mentions.
  const captionParts = caption.split(/(\s+)/).map((part, i) => {
    if (part.startsWith('#')) return <span key={i} className="text-[#00376b]">{part}</span>;
    if (part.startsWith('@')) return <span key={i} className="text-[#00376b]">{part}</span>;
    return part;
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        {/* Controls */}
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('instagram_post_generator.controls_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="ipg-username" className="text-xs">{t('instagram_post_generator.username_label')}</Label>
                <Input id="ipg-username" data-testid="ipg-username" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={30} /></div>
              <div className="space-y-1.5"><Label htmlFor="ipg-location" className="text-xs">{t('instagram_post_generator.location_label')}</Label>
                <Input id="ipg-location" data-testid="ipg-location" value={location} onChange={(e) => setLocation(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="ipg-avatar" className="text-xs">{t('instagram_post_generator.avatar_label')}</Label>
                <Input id="ipg-avatar" data-testid="ipg-avatar" type="file" accept="image/*" onChange={onAvatar} /></div>
              <div className="space-y-1.5"><Label htmlFor="ipg-image" className="text-xs">{t('instagram_post_generator.image_label')}</Label>
                <Input id="ipg-image" data-testid="ipg-image" type="file" accept="image/*" onChange={onImage} /></div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ipg-caption" className="text-xs">{t('instagram_post_generator.caption_label')}</Label>
              <Textarea id="ipg-caption" data-testid="ipg-caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} className="resize-y font-sans text-sm" maxLength={2200} />
              <p className="text-xs text-muted-foreground">{caption.length} / 2200</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5"><Label htmlFor="ipg-likes" className="text-xs">{t('instagram_post_generator.likes_label')}</Label>
                <Input id="ipg-likes" data-testid="ipg-likes" type="number" min={0} value={likes} onChange={(e) => setLikes(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="ipg-comments" className="text-xs">{t('instagram_post_generator.comments_label')}</Label>
                <Input id="ipg-comments" data-testid="ipg-comments" type="number" min={0} value={comments} onChange={(e) => setComments(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="ipg-time" className="text-xs">{t('instagram_post_generator.time_label')}</Label>
                <Input id="ipg-time" data-testid="ipg-time" value={timeAgo} onChange={(e) => setTimeAgo(e.target.value)} /></div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} data-testid="ipg-verified" />
              {t('instagram_post_generator.verified_label')}
            </label>
            <Button onClick={download} disabled={downloading} size="lg" className="gap-2 w-full sm:w-auto" data-testid="ipg-download"><Download className="h-4 w-4" />{downloading ? t('instagram_post_generator.preparing') : t('instagram_post_generator.download_cta')}</Button>
          </CardContent>
        </Card>

        {/* Live Instagram preview — pixel-faithful */}
        <div className="flex justify-center">
          <div ref={previewRef} className="w-[470px] bg-white text-[#262626] dark:bg-white dark:text-[#262626] rounded-md border border-[#dbdbdb] overflow-hidden font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif]" data-testid="ipg-preview">
            {/* Header */}
            <div className="flex items-center gap-3 px-4 py-3">
              <div className="h-8 w-8 shrink-0 rounded-full bg-gradient-to-tr from-[#fdf497] via-[#fd5949] to-[#d6249f] p-[2px]">
                <div className="h-full w-full overflow-hidden rounded-full bg-white">
                  {avatar ? <img src={avatar} alt="" className="h-full w-full object-cover" /> : <div className="h-full w-full bg-gradient-to-br from-[#fbb040] to-[#d6249f]" />}
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1 text-[14px] font-semibold leading-tight">
                  <span className="truncate">{username || 'username'}</span>
                  {verified ? (
                    <svg viewBox="0 0 40 40" className="h-3.5 w-3.5 shrink-0 fill-[#0095f6]" aria-label="Verified"><path d="M19.998 3.094 14.638 0l-2.972 5.15H5.432v6.354L0 14.64l3.094 5.359L0 25.358l5.432 3.137v5.905h6.234L14.638 40l5.36-3.094L25.358 40l3.137-5.6h6.105v-6.232l5.4-3.135L36.905 20l3.095-5.36-5.4-3.137V5.15h-6.105L25.358 0l-5.36 3.094Zm7.532 12.295-9.498 9.503L13 19.857l1.84-1.842 3.192 3.193 7.659-7.66 1.84 1.84Z"/></svg>
                  ) : null}
                </p>
                {location ? <p className="text-[12px] leading-tight">{location}</p> : null}
              </div>
              <MoreHorizontal className="h-5 w-5 shrink-0" />
            </div>

            {/* Image */}
            <div className="aspect-square w-full bg-[#fafafa]">
              {image ? (
                <img src={image} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#833ab4] via-[#fd1d1d] to-[#fcb045] p-12 text-center">
                  <p className="text-xl font-bold text-white drop-shadow">{t('instagram_post_generator.upload_hint')}</p>
                </div>
              )}
            </div>

            {/* Action bar */}
            <div className="flex items-center justify-between px-4 py-2">
              <div className="flex items-center gap-4">
                <Heart className="h-6 w-6" />
                <MessageCircle className="h-6 w-6 -scale-x-100" />
                <Send className="h-6 w-6" />
              </div>
              <Bookmark className="h-6 w-6" />
            </div>

            {/* Likes */}
            <p className="px-4 pb-1 text-[14px] font-semibold">{formatCount(Number(likes) || 0)} likes</p>

            {/* Caption */}
            <p className="px-4 text-[14px] leading-snug">
              <span className="font-semibold">{username || 'username'}</span>{' '}
              <span className="whitespace-pre-wrap">{captionParts}</span>
            </p>

            {/* View comments */}
            {Number(comments) > 0 ? (
              <p className="px-4 pt-1 text-[14px] text-[#8e8e8e]">View all {formatCount(Number(comments))} comments</p>
            ) : null}

            {/* Timestamp */}
            <p className="px-4 pb-3 pt-1 text-[10px] uppercase tracking-wide text-[#8e8e8e]">{timeAgo}</p>

            {/* Add a comment row */}
            <div className="flex items-center justify-between border-t border-[#efefef] px-4 py-3">
              <div className="flex items-center gap-3 text-[14px] text-[#8e8e8e]">
                <Smile className="h-6 w-6" />
                <span>Add a comment…</span>
              </div>
              <span className="text-[14px] font-semibold text-[#0095f6]">Post</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
