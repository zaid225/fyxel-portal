// YouTube Thumbnail Generator (social_media.youtube_thumbnail_generator).
//
// AI image generation: the user describes the thumbnail they want (subject,
// vibe, optional overlay text idea) and the backend generates a 16:9 PNG sized
// for YouTube (1280×720). A style Select feeds `extraInputs.style` to steer the
// high-CTR look.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageGenShell } from '@/components/tools/AiImageGenShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YoutubeThumbnailGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeThumbnailGeneratorPage({ category, tool }: YoutubeThumbnailGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [style, setStyle] = useState('high_ctr');
  return (
    <AiImageGenShell
      toolId="social_media.youtube_thumbnail_generator"
      toolFullSlug={slug}
      testidPrefix="ytt"
      promptLabel={t('youtube_thumbnail_generator.prompt_label', { defaultValue: 'Describe your thumbnail' })}
      promptPlaceholder={t('youtube_thumbnail_generator.prompt_placeholder', {
        defaultValue: 'e.g. shocked creator pointing at a glowing laptop, bold "I TRIED THIS" overlay, high contrast, dramatic lighting',
      })}
      promptHelp={t('youtube_thumbnail_generator.prompt_help', {
        defaultValue: 'Describe the subject, expression, and any overlay text idea. Generated as a 16:9 thumbnail (1280×720).',
      })}
      previewAspectClass="aspect-video"
      downloadName="youtube-thumbnail"
      extraInputs={{ style, aspect: '1280x720' }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="ytt-style">{t('youtube_thumbnail_generator.style_label', { defaultValue: 'Style' })}</Label>
          <Select value={style} onValueChange={setStyle}>
            <SelectTrigger id="ytt-style" data-testid="ytt-style"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="high_ctr">{t('youtube_thumbnail_generator.style_options.high_ctr', { defaultValue: 'High-CTR / clickbait' })}</SelectItem>
              <SelectItem value="clean">{t('youtube_thumbnail_generator.style_options.clean', { defaultValue: 'Clean & modern' })}</SelectItem>
              <SelectItem value="gaming">{t('youtube_thumbnail_generator.style_options.gaming', { defaultValue: 'Gaming' })}</SelectItem>
              <SelectItem value="vlog">{t('youtube_thumbnail_generator.style_options.vlog', { defaultValue: 'Vlog / lifestyle' })}</SelectItem>
              <SelectItem value="tech">{t('youtube_thumbnail_generator.style_options.tech', { defaultValue: 'Tech / tutorial' })}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
