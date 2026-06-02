// AI Grammar Fixer (ai.grammar_fixer).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface GrammarFixerPageProps { category: PublicCategory; tool: PublicTool; }
export default function GrammarFixerPage({ category, tool }: GrammarFixerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.grammar_fixer"
      toolFullSlug={slug}
      testidPrefix="gf"
      inputLabel={t('grammar_fixer.text_label')}
      inputPlaceholder={t('grammar_fixer.text_placeholder')}
      inputHelp={t('grammar_fixer.text_help')}
      inputRows={10}
    />
  );
}
