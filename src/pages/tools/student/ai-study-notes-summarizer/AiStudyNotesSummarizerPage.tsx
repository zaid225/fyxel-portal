// AI Study Notes Summarizer (student.ai_study_notes_summarizer).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiStudyNotesSummarizerPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiStudyNotesSummarizerPage({ category, tool }: AiStudyNotesSummarizerPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="student.ai_study_notes_summarizer"
      toolFullSlug={slug}
      testidPrefix="asn"
      inputLabel={t('ai_study_notes_summarizer.text_label', { defaultValue: 'Paste lecture / study notes' })}
      inputPlaceholder={t('ai_study_notes_summarizer.text_placeholder', { defaultValue: 'Paste full notes — the summarizer preserves dates, names, formulas, and definitions.' })}
      inputRows={14}
    />
  );
}
