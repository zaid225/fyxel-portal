// AI Citation Generator (student.ai_citation_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const STYLES = ['APA', 'MLA', 'Chicago', 'Harvard', 'IEEE', 'Vancouver'];

export interface AiCitationGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiCitationGeneratorPage({ category, tool }: AiCitationGeneratorPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [style, setStyle] = useState('APA');
  return (
    <AiPromptShell
      toolId="student.ai_citation_generator"
      toolFullSlug={slug}
      testidPrefix="acg"
      inputLabel={t('ai_citation_generator.text_label', { defaultValue: 'Reference (URL / DOI / book or article details)' })}
      inputPlaceholder={t('ai_citation_generator.text_placeholder', { defaultValue: 'e.g. https://doi.org/10.1145/3318464.3389730  or  Smith, J. (2024). Title. Publisher.' })}
      inputRows={6}
      extraInputs={{ style }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="acg-style">{t('ai_citation_generator.style_label', { defaultValue: 'Citation style' })}</Label>
          <Select value={style} onValueChange={setStyle}>
            <SelectTrigger id="acg-style" data-testid="acg-style"><SelectValue /></SelectTrigger>
            <SelectContent>{STYLES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
