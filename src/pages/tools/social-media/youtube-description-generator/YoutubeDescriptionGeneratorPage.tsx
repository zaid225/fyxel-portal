// YouTube Description Generator (social_media.youtube_description_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YoutubeDescriptionGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeDescriptionGeneratorPage({ category, tool }: YoutubeDescriptionGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="social_media.youtube_description_generator"
      toolFullSlug={slug}
      testidPrefix="ydg"
      inputLabel={t('youtube_description_generator.topic_label')}
      inputPlaceholder={t('youtube_description_generator.topic_placeholder')}
      inputHelp={t('youtube_description_generator.topic_help')}
      inputRows={8}
    />
  );
}
