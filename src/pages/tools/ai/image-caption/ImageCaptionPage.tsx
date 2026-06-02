// AI Image Caption (ai.image_caption).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageCaptionPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageCaptionPage({ category, tool }: ImageCaptionPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.image_caption"
      toolFullSlug={slug}
      testidPrefix="ic"
      inputLabel={t('image_caption.description_label')}
      inputPlaceholder={t('image_caption.description_placeholder')}
      inputHelp={t('image_caption.description_help')}
      inputRows={5}
    />
  );
}
