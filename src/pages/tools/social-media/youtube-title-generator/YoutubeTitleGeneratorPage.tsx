// YouTube Title Generator (social_media.youtube_title_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface YoutubeTitleGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function YoutubeTitleGeneratorPage({ category, tool }: YoutubeTitleGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="social_media.youtube_title_generator"
      toolFullSlug={slug}
      testidPrefix="ytt"
      charLimit={100}
      inputLabel={t('youtube_title_generator.topic_label')}
      inputPlaceholder={t('youtube_title_generator.topic_placeholder')}
      inputHelp={t('youtube_title_generator.topic_help')}
      inputRows={5}
    />
  );
}
