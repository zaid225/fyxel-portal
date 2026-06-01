// Code Explainer (ai.code_explainer).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CodeExplainerPageProps { category: PublicCategory; tool: PublicTool; }
export default function CodeExplainerPage({ category, tool }: CodeExplainerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.code_explainer"
      toolFullSlug={slug}
      testidPrefix="ce"
      inputLabel={t('code_explainer.code_label')}
      inputPlaceholder={t('code_explainer.code_placeholder')}
      inputHelp={t('code_explainer.code_help')}
      inputRows={14}
    />
  );
}
