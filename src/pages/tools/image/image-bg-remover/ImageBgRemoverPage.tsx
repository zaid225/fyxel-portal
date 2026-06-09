// ImageBgRemover (image.image_bg_remover) — AI image edit (image → image).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageEditShell } from '@/components/tools/AiImageEditShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageBgRemoverPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageBgRemoverPage({ category, tool }: ImageBgRemoverPageProps) {
  const { t } = useTranslation('tools');
  const slug = `/tools/${category.slug}/${tool.slug}`;
  return (
    <ToolPageShell category={category} tool={tool}>
      <AiImageEditShell
        toolId="image.image_bg_remover"
        toolFullSlug={slug}
        testidPrefix="image_bg_remover"
        inputLabel={t('image_bg_remover.file_label')}
        inputHelp={t('image_bg_remover.upload_hint')}
        downloadName="background-removed"
      />
    </ToolPageShell>
  );
}
