// Content Improver (ai.content_improver).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ContentImproverPageProps { category: PublicCategory; tool: PublicTool; }
export default function ContentImproverPage({ category, tool }: ContentImproverPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.content_improver"
      toolFullSlug={slug}
      testidPrefix="ci"
      inputLabel={t('content_improver.text_label')}
      inputPlaceholder={t('content_improver.text_placeholder')}
      inputHelp={t('content_improver.text_help')}
      inputRows={12}
    />
  );
}
