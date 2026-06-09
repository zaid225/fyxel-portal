// AI Grammar & Spell Checker (text.ai_grammar_spell_checker).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiGrammarSpellCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiGrammarSpellCheckerPage({ category, tool }: AiGrammarSpellCheckerPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="text.ai_grammar_spell_checker"
      toolFullSlug={slug}
      testidPrefix="ags"
      inputLabel={t('ai_grammar_spell_checker.text_label', { defaultValue: 'Paste text to check' })}
      inputPlaceholder={t('ai_grammar_spell_checker.text_placeholder', { defaultValue: 'Paste text — the checker returns the corrected version plus a list of changes.' })}
      inputRows={12}
    />
  );
}
