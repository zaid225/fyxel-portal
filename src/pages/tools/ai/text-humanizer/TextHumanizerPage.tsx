// AI Text Humanizer (ai.text_humanizer).
// Plain-text output: rewrites AI-sounding text to read like natural human prose.
// RAG-guided on the backend (human_texts corpus); FE is a standard AiPromptShell.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TextHumanizerPageProps { category: PublicCategory; tool: PublicTool; }

export default function TextHumanizerPage({ category, tool }: TextHumanizerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body slug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.text_humanizer"
      toolFullSlug={slug}
      testidPrefix="th"
      inputLabel={t('text_humanizer.text_label')}
      inputPlaceholder={t('text_humanizer.text_placeholder')}
      inputHelp={t('text_humanizer.text_help')}
      inputRows={10}
      outputKey="text"
    />
  );
}
