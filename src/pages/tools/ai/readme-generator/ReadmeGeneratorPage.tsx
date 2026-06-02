// AI README Generator (ai.readme_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ReadmeGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function ReadmeGeneratorPage({ category, tool }: ReadmeGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.readme_generator"
      toolFullSlug={slug}
      testidPrefix="rg"
      inputLabel={t('readme_generator.project_label')}
      inputPlaceholder={t('readme_generator.project_placeholder')}
      inputHelp={t('readme_generator.project_help')}
      inputRows={8}
    />
  );
}
