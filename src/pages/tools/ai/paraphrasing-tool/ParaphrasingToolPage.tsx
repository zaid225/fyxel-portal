// Paraphrasing Tool (ai.paraphrasing_tool).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ParaphrasingToolPageProps { category: PublicCategory; tool: PublicTool; }
export default function ParaphrasingToolPage({ category, tool }: ParaphrasingToolPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.paraphrasing_tool"
      toolFullSlug={slug}
      testidPrefix="pt"
      inputLabel={t('paraphrasing_tool.text_label')}
      inputPlaceholder={t('paraphrasing_tool.text_placeholder')}
      inputHelp={t('paraphrasing_tool.text_help')}
      inputRows={10}
    />
  );
}
