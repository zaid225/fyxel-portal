// RedditVideoDownloader (social_media.reddit_video_downloader) — server-bound proxy.
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Resolution { quality: string; url: string }

export interface RedditVideoDownloaderPageProps { category: PublicCategory; tool: PublicTool; }
export default function RedditVideoDownloaderPage({ category, tool }: RedditVideoDownloaderPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { url: string };
const redditVideoDownloaderSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: redditVideoDownloaderSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="social_media.reddit_video_downloader"
      toolFullSlug={slug}
      testidPrefix="reddit_video_downloader"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="reddit_video_downloader-in"
            labelKey="reddit_video_downloader.input_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="reddit_video_downloader-in"
            placeholder={t('reddit_video_downloader.input_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('reddit_video_downloader.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const title = outputs.title as string | undefined;
        const subreddit = outputs.subreddit as string | undefined;
        const videoUrl = outputs.video_url as string | undefined;
        const audioUrl = outputs.audio_url as string | undefined;
        const resolutions = (outputs.resolutions as Resolution[] | undefined) ?? [];
        const durationS = outputs.duration_s as number | null | undefined;
        const isGif = Boolean(outputs.is_gif);
        const note = outputs.note as string | undefined;

        return (
          <div className="space-y-4">
            {title ? (
              <h3 className="break-words text-sm font-medium" data-testid="reddit_video_downloader-title">
                {title}
              </h3>
            ) : null}
            <div className="flex flex-wrap items-center gap-2" data-testid="reddit_video_downloader-meta">
              {subreddit ? (
                <Badge variant="secondary">{t('reddit_video_downloader.subreddit_badge', { subreddit })}</Badge>
              ) : null}
              {durationS != null ? (
                <Badge variant="outline">
                  {t('reddit_video_downloader.duration_badge', { seconds: Math.round(durationS) })}
                </Badge>
              ) : null}
              {isGif ? <Badge variant="outline">{t('reddit_video_downloader.gif_badge')}</Badge> : null}
            </div>

            {note ? (
              <Alert variant="default" data-testid="reddit_video_downloader-note">
                <AlertDescription className="text-xs">{note}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap gap-4" data-testid="reddit_video_downloader-links">
              {videoUrl ? (
                <a
                  href={videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline"
                  data-testid="reddit_video_downloader-video-link"
                >
                  {t('reddit_video_downloader.video_link')}
                </a>
              ) : null}
              {audioUrl ? (
                <a
                  href={audioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline"
                  data-testid="reddit_video_downloader-audio-link"
                >
                  {t('reddit_video_downloader.audio_link')}
                </a>
              ) : null}
            </div>

            {resolutions.length > 0 ? (
              <div>
                <h4 className="mb-2 text-sm font-medium">{t('reddit_video_downloader.resolutions_heading')}</h4>
                <ul className="space-y-1" data-testid="reddit_video_downloader-resolutions">
                  {resolutions.map((r) => (
                    <li
                      key={r.quality}
                      className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-sm"
                    >
                      <span>{r.quality}</span>
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        {t('reddit_video_downloader.download_link')}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        );
      }}
    />
  );
}
