// ImageObjectRemover (image.image_object_remover) — AI image edit (image + instruction → image).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageEditShell } from '@/components/tools/AiImageEditShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageObjectRemoverPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageObjectRemoverPage({ category, tool }: ImageObjectRemoverPageProps) {
  const { t } = useTranslation('tools');
  const slug = `/tools/${category.slug}/${tool.slug}`;
  return (
    <ToolPageShell category={category} tool={tool}>
      <AiImageEditShell
        toolId="image.image_object_remover"
        toolFullSlug={slug}
        testidPrefix="image_object_remover"
        inputLabel={t('image_object_remover.image_label')}
        showInstruction
        instructionLabel={t('image_object_remover.instruction_label')}
        instructionPlaceholder={t('image_object_remover.instruction_placeholder')}
        instructionHelp={t('image_object_remover.instruction_help')}
        downloadName="object-removed"
      />
    </ToolPageShell>
  );
}
