// AI Screenshot → Code (image.ai_screenshot_to_code) — vision tool.
// Upload a UI screenshot; a vision model returns code that reproduces it.
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageShell } from '@/components/tools/AiImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiScreenshotToCodePageProps { category: PublicCategory; tool: PublicTool; }
export default function AiScreenshotToCodePage({ category, tool }: AiScreenshotToCodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body slug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiImageShell
      toolId="image.ai_screenshot_to_code"
      toolFullSlug={slug}
      testidPrefix="s2c"
      inputLabel={t('ai_screenshot_to_code.image_upload_label', { defaultValue: 'Upload a UI screenshot' })}
      inputHelp={t('ai_screenshot_to_code.image_upload_help', {
        defaultValue:
          'We generate a single self-contained HTML + Tailwind file that reproduces the layout. Copy the code from the output below.',
      })}
      downloadCodeAs="screenshot-to-code.html"
    />
  );
}
