// Bio Character Counter (social_media.bio_character_counter).
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface PlatformRow { id: string; name: string; limit: number; count: number; remaining: number; over_limit: boolean; pct: number }

export interface BioCharacterCounterPageProps { category: PublicCategory; tool: PublicTool; }
export default function BioCharacterCounterPage({ category, tool }: BioCharacterCounterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Designer • Developer • Cat parent\nBuilding tools that ship at https://app.fyxel.com');
  const [data, setData] = useState<{ platforms: PlatformRow[]; words: number; lines: number } | null>(null);

  // Live-recompute on every keystroke (handler is pure, ~0.1ms for typical bios).
  useEffect(() => {
    if (!text) { setData(null); return; }
    let cancelled = false;
    socialMediaRunner.run({ toolId: 'social_media.bio_character_counter', toolSlug: slug, inputs: { text } }).then((r) => {
      if (cancelled || !r.ok) return;
      const o = r.outputs as Record<string, unknown>;
      setData({
        platforms: Array.isArray(o.platforms) ? o.platforms as PlatformRow[] : [],
        words: typeof o.words === 'number' ? o.words : 0,
        lines: typeof o.lines === 'number' ? o.lines : 0,
      });
    });
    return () => { cancelled = true; };
  }, [text, slug]);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('bio_character_counter.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bcc-text">{t('bio_character_counter.text_label')}</Label>
            <Textarea id="bcc-text" data-testid="bcc-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="resize-y" />
          </div>
          {data ? (
            <div className="flex gap-4 text-xs text-muted-foreground">
              <span>{t('bio_character_counter.words_chip', { n: data.words })}</span>
              <span>{t('bio_character_counter.lines_chip', { n: data.lines })}</span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('bio_character_counter.limits_heading')}</CardTitle></CardHeader>
        <CardContent>
          {data && data.platforms.length > 0 ? (
            <ul className="space-y-2" data-testid="bcc-platforms">
              {data.platforms.map((p) => (
                <li key={p.id} className="space-y-1">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium">{p.name}</span>
                    <span className={`font-mono tabular-nums ${p.over_limit ? 'text-destructive font-semibold' : 'text-muted-foreground'}`} data-testid={`bcc-${p.id}`}>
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
          ) : <p className="text-sm text-muted-foreground">{t('bio_character_counter.empty_state')}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
