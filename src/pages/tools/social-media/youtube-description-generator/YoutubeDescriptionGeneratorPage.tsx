// YouTube Description Generator (social_media.youtube_description_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiTextOrImageShell } from '@/components/tools/AiTextOrImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YoutubeDescriptionGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeDescriptionGeneratorPage({ category, tool }: YoutubeDescriptionGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiTextOrImageShell
      toolId="social_media.youtube_description_generator"
      toolFullSlug={slug}
      testidPrefix="ydg"
      textLabel={t('youtube_description_generator.topic_label')}
      textPlaceholder={t('youtube_description_generator.topic_placeholder')}
      textHelp={t('youtube_description_generator.topic_help')}
      textRows={8}
      imageLabel={t('youtube_description_generator.image_label', { defaultValue: 'Upload a thumbnail or frame' })}
      imageHelp={t('youtube_description_generator.image_help', { defaultValue: 'We\'ll draft a description based on what\'s in the image.' })}
    />
  );
}
