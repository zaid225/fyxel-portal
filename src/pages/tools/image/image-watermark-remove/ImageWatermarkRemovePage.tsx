// ImageWatermarkRemove (image.image_watermark_remove) — AI image edit (image → image).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageEditShell } from '@/components/tools/AiImageEditShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageWatermarkRemovePageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageWatermarkRemovePage({ category, tool }: ImageWatermarkRemovePageProps) {
  const { t } = useTranslation('tools');
  const slug = `/tools/${category.slug}/${tool.slug}`;
  return (
    <ToolPageShell category={category} tool={tool}>
      <AiImageEditShell
        toolId="image.image_watermark_remove"
        toolFullSlug={slug}
        testidPrefix="image_watermark_remove"
        inputLabel={t('image_watermark_remove.file_label')}
        inputHelp={t('image_watermark_remove.upload_hint')}
        downloadName="watermark-removed"
      />
    </ToolPageShell>
  );
}
