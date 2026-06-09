// AI Hashtag Generator (social_media.ai_hashtag_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiTextOrImageShell } from '@/components/tools/AiTextOrImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiHashtagGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiHashtagGeneratorPage({ category, tool }: AiHashtagGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiTextOrImageShell
      toolId="social_media.ai_hashtag_generator"
      toolFullSlug={slug}
      testidPrefix="ahg"
      textLabel={t('ai_hashtag_generator.topic_label')}
      textPlaceholder={t('ai_hashtag_generator.topic_placeholder')}
      textHelp={t('ai_hashtag_generator.topic_help')}
      textRows={5}
      imageLabel={t('ai_hashtag_generator.image_label', { defaultValue: 'Upload an image' })}
      imageHelp={t('ai_hashtag_generator.image_help', { defaultValue: 'We\'ll suggest hashtags based on what\'s in the image.' })}
      extraInputs={{ count: 15 }}
    />
  );
}
