// OG Image Generator (social_media.og_image_generator).
//
// AI image generation: the user describes the social-share / Open Graph image
// they want and the backend generates a 1200×630-style PNG. A style Select
// feeds `extraInputs.style` so users can steer the look without prompt craft.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageGenShell } from '@/components/tools/AiImageGenShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface OgImageGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function OgImageGeneratorPage({ category, tool }: OgImageGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [style, setStyle] = useState('gradient');
  return (
    <AiImageGenShell
      toolId="social_media.og_image_generator"
      toolFullSlug={slug}
      testidPrefix="ogi"
      promptLabel={t('og_image_generator.prompt_label', { defaultValue: 'Describe your OG image' })}
      promptPlaceholder={t('og_image_generator.prompt_placeholder', {
        defaultValue: 'e.g. "Ship faster, ship better" — bold headline over a deep-blue gradient with subtle abstract shapes',
      })}
      promptHelp={t('og_image_generator.prompt_help', {
        defaultValue: 'Mention the headline text, mood, and any colors. Sized for social link previews (1200×630).',
      })}
      previewAspectClass="aspect-[1200/630]"
      downloadName="og-image"
      extraInputs={{ style, aspect: '1200x630' }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="ogi-style">{t('og_image_generator.style_label', { defaultValue: 'Style' })}</Label>
          <Select value={style} onValueChange={setStyle}>
            <SelectTrigger id="ogi-style" data-testid="ogi-style"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="gradient">{t('og_image_generator.style_options.gradient', { defaultValue: 'Gradient' })}</SelectItem>
              <SelectItem value="minimal">{t('og_image_generator.style_options.minimal', { defaultValue: 'Minimal' })}</SelectItem>
              <SelectItem value="bold">{t('og_image_generator.style_options.bold', { defaultValue: 'Bold & punchy' })}</SelectItem>
              <SelectItem value="photographic">{t('og_image_generator.style_options.photographic', { defaultValue: 'Photographic' })}</SelectItem>
              <SelectItem value="illustration">{t('og_image_generator.style_options.illustration', { defaultValue: 'Illustration' })}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
