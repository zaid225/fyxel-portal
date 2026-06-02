// AI Text Detection (ai.text_detection).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TextDetectionPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextDetectionPage({ category, tool }: TextDetectionPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.text_detection"
      toolFullSlug={slug}
      testidPrefix="td"
      inputLabel={t('text_detection.text_label')}
      inputPlaceholder={t('text_detection.text_placeholder')}
      inputHelp={t('text_detection.text_help')}
      inputRows={10}
    />
  );
}
