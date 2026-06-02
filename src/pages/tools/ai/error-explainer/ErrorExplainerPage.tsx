// AI Error Message Explainer (ai.error_explainer).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ErrorExplainerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ErrorExplainerPage({ category, tool }: ErrorExplainerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.error_explainer"
      toolFullSlug={slug}
      testidPrefix="ee"
      inputLabel={t('error_explainer.error_label')}
      inputPlaceholder={t('error_explainer.error_placeholder')}
      inputHelp={t('error_explainer.error_help')}
      inputRows={10}
    />
  );
}
