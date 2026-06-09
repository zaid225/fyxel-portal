// AI Alt Text Generator (ai.alt_text_generator) — image → alt text.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageShell } from '@/components/tools/AiImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AltTextGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AltTextGeneratorPage({ category, tool }: AltTextGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiImageShell
      toolId="ai.alt_text_generator"
      toolFullSlug={slug}
      testidPrefix="atg"
      inputLabel={t('alt_text_generator.image_upload_label', { defaultValue: 'Upload an image' })}
      inputHelp={t('alt_text_generator.image_upload_help', {
        defaultValue: 'We generate a concise, screen-reader-friendly alt attribute (8–15 words) describing your image.',
      })}
    />
  );
}
