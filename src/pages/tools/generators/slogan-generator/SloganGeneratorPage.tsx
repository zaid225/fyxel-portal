// Slogan Generator (generators.slogan_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SloganGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SloganGeneratorPage({ category, tool }: SloganGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [tone, setTone] = useState('bold');
  return (
    <AiPromptShell
      toolId="generators.slogan_generator"
      toolFullSlug={slug}
      testidPrefix="slg"
      inputLabel={t('slogan_generator.text_label')}
      inputPlaceholder={t('slogan_generator.text_placeholder')}
      inputHelp={t('slogan_generator.text_help')}
      inputRows={5}
      extraInputs={{ count: Number(count), tone }}
      knobs={
        <div className="flex flex-wrap gap-4">
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="slg-count">{t('slogan_generator.count_label')}</Label>
            <Select value={count} onValueChange={setCount}>
              <SelectTrigger id="slg-count" data-testid="slg-count"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3</SelectItem>
                <SelectItem value="5">5</SelectItem>
                <SelectItem value="8">8</SelectItem>
                <SelectItem value="10">10</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="slg-tone">{t('slogan_generator.tone_label')}</Label>
            <Select value={tone} onValueChange={setTone}>
              <SelectTrigger id="slg-tone" data-testid="slg-tone"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="bold">{t('slogan_generator.tone_options.bold')}</SelectItem>
                <SelectItem value="friendly">{t('slogan_generator.tone_options.friendly')}</SelectItem>
                <SelectItem value="luxury">{t('slogan_generator.tone_options.luxury')}</SelectItem>
                <SelectItem value="minimal">{t('slogan_generator.tone_options.minimal')}</SelectItem>
                <SelectItem value="playful">{t('slogan_generator.tone_options.playful')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
