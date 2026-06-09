// Instagram Post Generator (social_media.instagram_post_generator).
//
// AI image generation: the user describes the Instagram post image they want
// and the backend generates a square (1:1) PNG. A style Select feeds
// `extraInputs.style` to steer the aesthetic.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiImageGenShell } from '@/components/tools/AiImageGenShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramPostGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramPostGeneratorPage({ category, tool }: InstagramPostGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [style, setStyle] = useState('vibrant');
  return (
    <AiImageGenShell
      toolId="social_media.instagram_post_generator"
      toolFullSlug={slug}
      testidPrefix="ipg"
      promptLabel={t('instagram_post_generator.prompt_label', { defaultValue: 'Describe your Instagram post image' })}
      promptPlaceholder={t('instagram_post_generator.prompt_placeholder', {
        defaultValue: 'e.g. flat-lay of a cozy morning coffee and an open notebook, warm natural light, muted earthy tones',
      })}
      promptHelp={t('instagram_post_generator.prompt_help', {
        defaultValue: 'Describe the subject, mood, and lighting. Generated as a square 1:1 image, ready to post.',
      })}
      previewAspectClass="aspect-square"
      downloadName="instagram-post"
      extraInputs={{ style, aspect: '1080x1080' }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="ipg-style">{t('instagram_post_generator.style_label', { defaultValue: 'Style' })}</Label>
          <Select value={style} onValueChange={setStyle}>
            <SelectTrigger id="ipg-style" data-testid="ipg-style"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="vibrant">{t('instagram_post_generator.style_options.vibrant', { defaultValue: 'Vibrant' })}</SelectItem>
              <SelectItem value="minimal">{t('instagram_post_generator.style_options.minimal', { defaultValue: 'Minimal' })}</SelectItem>
              <SelectItem value="photographic">{t('instagram_post_generator.style_options.photographic', { defaultValue: 'Photographic' })}</SelectItem>
              <SelectItem value="aesthetic">{t('instagram_post_generator.style_options.aesthetic', { defaultValue: 'Aesthetic / pastel' })}</SelectItem>
              <SelectItem value="3d">{t('instagram_post_generator.style_options.3d', { defaultValue: '3D render' })}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
