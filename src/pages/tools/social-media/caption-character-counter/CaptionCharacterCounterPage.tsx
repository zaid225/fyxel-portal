// Caption Character Counter (social_media.caption_character_counter).
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Hash, AtSign, Smile, Link as LinkIcon } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface PlatformRow { id: string; name: string; limit: number; count: number; remaining: number; over_limit: boolean; pct: number }
interface CaptionData { platforms: PlatformRow[]; words: number; lines: number; hashtags: string[]; hashtag_count: number; mention_count: number; url_count: number; emoji_count: number }

export interface CaptionCharacterCounterPageProps { category: PublicCategory; tool: PublicTool; }
export default function CaptionCharacterCounterPage({ category, tool }: CaptionCharacterCounterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Sunday recharge ☕️ before the sprint kicks off 🚀\n\nWhat\'s your weekend reset ritual? Drop it in the comments 👇\n\n#productdesign #buildinpublic #ux #saas #startup');
  const [data, setData] = useState<CaptionData | null>(null);

  useEffect(() => {
    if (!text) { setData(null); return; }
    let cancelled = false;
    socialMediaRunner.run({ toolId: 'social_media.caption_character_counter', toolSlug: slug, inputs: { text } }).then((r) => {
      if (cancelled || !r.ok) return;
      const o = r.outputs as Record<string, unknown>;
      setData({
        platforms: Array.isArray(o.platforms) ? o.platforms as PlatformRow[] : [],
        words: typeof o.words === 'number' ? o.words : 0,
        lines: typeof o.lines === 'number' ? o.lines : 0,
        hashtags: Array.isArray(o.hashtags) ? o.hashtags as string[] : [],
        hashtag_count: typeof o.hashtag_count === 'number' ? o.hashtag_count : 0,
        mention_count: typeof o.mention_count === 'number' ? o.mention_count : 0,
        url_count: typeof o.url_count === 'number' ? o.url_count : 0,
        emoji_count: typeof o.emoji_count === 'number' ? o.emoji_count : 0,
      });
    });
    return () => { cancelled = true; };
  }, [text, slug]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('caption_character_counter.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="ccc-text">{t('caption_character_counter.text_label')}</Label>
            <Textarea id="ccc-text" data-testid="ccc-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} className="resize-y" />
          </div>
          {data ? (
            <div className="flex flex-wrap gap-4 text-xs">
              <span className="inline-flex items-center gap-1"><Hash className="h-3.5 w-3.5" />{data.hashtag_count}</span>
              <span className="inline-flex items-center gap-1"><AtSign className="h-3.5 w-3.5" />{data.mention_count}</span>
              <span className="inline-flex items-center gap-1"><Smile className="h-3.5 w-3.5" />{data.emoji_count}</span>
              <span className="inline-flex items-center gap-1"><LinkIcon className="h-3.5 w-3.5" />{data.url_count}</span>
              <span className="text-muted-foreground">· {data.words} words · {data.lines} lines</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('caption_character_counter.limits_heading')}</CardTitle></CardHeader>
        <CardContent>
          {data && data.platforms.length > 0 ? (
            <ul className="space-y-2" data-testid="ccc-platforms">
              {data.platforms.map((p) => (
                <li key={p.id} className="space-y-1">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">{p.name}</span>
                    <span className={`font-mono tabular-nums ${p.over_limit ? 'text-destructive font-semibold' : 'text-muted-foreground'}`} data-testid={`ccc-${p.id}`}>
                      {p.count} / {p.limit}
                      {p.over_limit ? <span className="ml-2 text-destructive">+{p.count - p.limit}</span> : <span className="ml-2 text-muted-foreground">−{p.remaining}</span>}
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded bg-muted">
                    <div className={`h-full transition-all ${p.over_limit ? 'bg-destructive' : p.pct > 80 ? 'bg-amber-500' : 'bg-primary'}`} style={{ width: `${Math.min(100, p.pct)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">{t('caption_character_counter.empty_state')}</p>}
        </CardContent>
      </Card>

      {data && data.hashtags.length > 0 ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('caption_character_counter.hashtags_heading')}</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-1.5" data-testid="ccc-hashtags">
              {data.hashtags.map((h, i) => (<span key={i} className="rounded-md border bg-muted/30 px-2 py-0.5 text-xs font-mono">{h}</span>))}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
