// Universal Caption Generator (social_media.universal_caption_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiTextOrImageShell } from '@/components/tools/AiTextOrImageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const PLATFORMS = ['instagram', 'twitter', 'linkedin', 'tiktok', 'facebook', 'threads', 'pinterest', 'youtube'];

export interface UniversalCaptionGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function UniversalCaptionGeneratorPage({ category, tool }: UniversalCaptionGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [platform, setPlatform] = useState('instagram');
  return (
    <AiTextOrImageShell
      toolId="social_media.universal_caption_generator"
      toolFullSlug={slug}
      testidPrefix="ucg"
      textLabel={t('universal_caption_generator.topic_label')}
      textPlaceholder={t('universal_caption_generator.topic_placeholder')}
      textHelp={t('universal_caption_generator.topic_help')}
      textRows={5}
      imageLabel={t('universal_caption_generator.image_label', { defaultValue: 'Upload an image' })}
      imageHelp={t('universal_caption_generator.image_help', { defaultValue: 'We\'ll write a caption based on what\'s in the image.' })}
      extraInputs={{ platform }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="ucg-platform">{t('universal_caption_generator.platform_label')}</Label>
          <Select value={platform} onValueChange={setPlatform}>
            <SelectTrigger id="ucg-platform" data-testid="ucg-platform"><SelectValue /></SelectTrigger>
            <SelectContent>{PLATFORMS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
