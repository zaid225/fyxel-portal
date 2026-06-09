// AI Code Bug Finder (ai.code_bug_finder).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CodeBugFinderPageProps { category: PublicCategory; tool: PublicTool; }
export default function CodeBugFinderPage({ category, tool }: CodeBugFinderPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.code_bug_finder"
      toolFullSlug={slug}
      testidPrefix="cbf"
      inputLabel={t('code_bug_finder.code_label')}
      inputPlaceholder={t('code_bug_finder.code_placeholder')}
      inputHelp={t('code_bug_finder.code_help')}
      inputRows={14}
    />
  );
}
