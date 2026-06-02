// RedditVideoDownloader (social_media.reddit_video_downloader) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RedditVideoDownloaderPageProps { category: PublicCategory; tool: PublicTool; }
export default function RedditVideoDownloaderPage({ category, tool }: RedditVideoDownloaderPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="social_media.reddit_video_downloader" toolFullSlug={slug} testidPrefix="reddit_video_downloader"
      canRun={v.trim().length > 0} buildInputs={() => ({ url: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="reddit_video_downloader-in">{t('reddit_video_downloader.input_label')}</Label>
        <Input id="reddit_video_downloader-in" data-testid="reddit_video_downloader-in" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('reddit_video_downloader.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('reddit_video_downloader.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="reddit_video_downloader-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
