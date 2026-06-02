// AI Alt Text Generator (ai.alt_text_generator).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AltTextGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AltTextGeneratorPage({ category, tool }: AltTextGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.alt_text_generator"
      toolFullSlug={slug}
      testidPrefix="atg"
      inputLabel={t('alt_text_generator.image_label')}
      inputPlaceholder={t('alt_text_generator.image_placeholder')}
      inputHelp={t('alt_text_generator.image_help')}
      inputRows={5}
    />
  );
}
