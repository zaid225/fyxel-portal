// AI Image Caption (ai.image_caption) — image → social caption.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageShell } from '@/components/tools/AiImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface ImageCaptionPageProps { category: PublicCategory; tool: PublicTool; }
export default function ImageCaptionPage({ category, tool }: ImageCaptionPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiImageShell
      toolId="ai.image_caption"
      toolFullSlug={slug}
      testidPrefix="ic"
      inputLabel={t('image_caption.image_upload_label', { defaultValue: 'Upload an image' })}
      inputHelp={t('image_caption.image_upload_help', {
        defaultValue: 'We write a 2–3 sentence social-media caption with relevant hashtags for your image.',
      })}
    />
  );
}
