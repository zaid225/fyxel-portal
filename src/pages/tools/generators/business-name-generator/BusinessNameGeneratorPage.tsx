// Business Name Generator (generators.business_name_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface BusinessNameGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function BusinessNameGeneratorPage({ category, tool }: BusinessNameGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [style, setStyle] = useState('modern');
  return (
    <AiPromptShell
      toolId="generators.business_name_generator"
      toolFullSlug={slug}
      testidPrefix="bng"
      inputLabel={t('business_name_generator.text_label')}
      inputPlaceholder={t('business_name_generator.text_placeholder')}
      inputHelp={t('business_name_generator.text_help')}
      inputRows={5}
      extraInputs={{ count: Number(count), style }}
      knobs={
        <div className="flex flex-wrap gap-4">
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="bng-count">{t('business_name_generator.count_label')}</Label>
            <Select value={count} onValueChange={setCount}>
              <SelectTrigger id="bng-count" data-testid="bng-count"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="3">3</SelectItem>
                <SelectItem value="5">5</SelectItem>
                <SelectItem value="8">8</SelectItem>
                <SelectItem value="10">10</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="bng-style">{t('business_name_generator.style_label')}</Label>
            <Select value={style} onValueChange={setStyle}>
              <SelectTrigger id="bng-style" data-testid="bng-style"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="modern">{t('business_name_generator.style_options.modern')}</SelectItem>
                <SelectItem value="playful">{t('business_name_generator.style_options.playful')}</SelectItem>
                <SelectItem value="professional">{t('business_name_generator.style_options.professional')}</SelectItem>
                <SelectItem value="abstract">{t('business_name_generator.style_options.abstract')}</SelectItem>
                <SelectItem value="classic">{t('business_name_generator.style_options.classic')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
