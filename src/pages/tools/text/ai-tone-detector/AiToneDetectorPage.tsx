// AI Tone Detector (text.ai_tone_detector).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiToneDetectorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiToneDetectorPage({ category, tool }: AiToneDetectorPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="text.ai_tone_detector"
      toolFullSlug={slug}
      testidPrefix="atd"
      inputLabel={t('ai_tone_detector.text_label', { defaultValue: 'Paste text to analyse' })}
      inputPlaceholder={t('ai_tone_detector.text_placeholder', { defaultValue: 'Paste a message, email, or paragraph…' })}
      inputRows={8}
    />
  );
}
