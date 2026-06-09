// ImageUpscaler (image.image_upscaler) — AI image enhance/upscale (image → image).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageEditShell } from '@/components/tools/AiImageEditShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageUpscalerPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageUpscalerPage({ category, tool }: ImageUpscalerPageProps) {
  const { t } = useTranslation('tools');
  const slug = `/tools/${category.slug}/${tool.slug}`;
  return (
    <ToolPageShell category={category} tool={tool}>
      <AiImageEditShell
        toolId="image.image_upscaler"
        toolFullSlug={slug}
        testidPrefix="image_upscaler"
        inputLabel={t('image_upscaler.file_label', { defaultValue: 'Upload an image to enhance' })}
        inputHelp={t('image_upscaler.upload_hint', {
          defaultValue: 'We sharpen detail, reduce noise/blur, and crisp up edges to produce a higher-quality version.',
        })}
        downloadName="upscaled"
      />
    </ToolPageShell>
  );
}
