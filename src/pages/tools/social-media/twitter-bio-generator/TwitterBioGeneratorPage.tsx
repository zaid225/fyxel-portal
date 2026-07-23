// Twitter / X Bio Generator (social_media.twitter_bio_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TwitterBioGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TwitterBioGeneratorPage({ category, tool }: TwitterBioGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="social_media.twitter_bio_generator"
      toolFullSlug={slug}
      testidPrefix="tbg"
      charLimit={160}
      inputLabel={t('twitter_bio_generator.about_label')}
      inputPlaceholder={t('twitter_bio_generator.about_placeholder')}
      inputHelp={t('twitter_bio_generator.about_help')}
      inputRows={6}
    />
  );
}
