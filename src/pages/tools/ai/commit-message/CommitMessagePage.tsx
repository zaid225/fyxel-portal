// AI Commit Message Generator (ai.commit_message).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CommitMessagePageProps { category: PublicCategory; tool: PublicTool; }
export default function CommitMessagePage({ category, tool }: CommitMessagePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.commit_message"
      toolFullSlug={slug}
      testidPrefix="cm"
      inputLabel={t('commit_message.diff_label')}
      inputPlaceholder={t('commit_message.diff_placeholder')}
      inputHelp={t('commit_message.diff_help')}
      inputRows={12}
    />
  );
}
