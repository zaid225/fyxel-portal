// Instagram Bio Generator (social_media.instagram_bio_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramBioGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramBioGeneratorPage({ category, tool }: InstagramBioGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="social_media.instagram_bio_generator"
      toolFullSlug={slug}
      testidPrefix="ibg"
      charLimit={150}
      inputLabel={t('instagram_bio_generator.about_label')}
      inputPlaceholder={t('instagram_bio_generator.about_placeholder')}
      inputHelp={t('instagram_bio_generator.about_help')}
      inputRows={6}
    />
  );
}
