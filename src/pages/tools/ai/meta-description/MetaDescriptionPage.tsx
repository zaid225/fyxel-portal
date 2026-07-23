// AI Meta Description Generator (ai.meta_description).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface MetaDescriptionPageProps { category: PublicCategory; tool: PublicTool; }
export default function MetaDescriptionPage({ category, tool }: MetaDescriptionPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.meta_description"
      toolFullSlug={slug}
      testidPrefix="md"
      charLimit={158}
      inputLabel={t('meta_description.text_label')}
      inputPlaceholder={t('meta_description.text_placeholder')}
      inputHelp={t('meta_description.text_help')}
      inputRows={8}
    />
  );
}
