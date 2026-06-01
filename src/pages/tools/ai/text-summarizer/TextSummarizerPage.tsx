// Text Summarizer (ai.text_summarizer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TextSummarizerPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextSummarizerPage({ category, tool }: TextSummarizerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [length, setLength] = useState('3');
  return (
    <AiPromptShell
      toolId="ai.text_summarizer"
      toolFullSlug={slug}
      testidPrefix="ts"
      inputLabel={t('text_summarizer.text_label')}
      inputPlaceholder={t('text_summarizer.text_placeholder')}
      inputHelp={t('text_summarizer.text_help')}
      inputRows={10}
      extraInputs={{ length: Number(length) }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="ts-length">{t('text_summarizer.length_label')}</Label>
          <Select value={length} onValueChange={setLength}>
            <SelectTrigger id="ts-length" data-testid="ts-length"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{t('text_summarizer.length_options.1')}</SelectItem>
              <SelectItem value="3">{t('text_summarizer.length_options.3')}</SelectItem>
              <SelectItem value="5">{t('text_summarizer.length_options.5')}</SelectItem>
              <SelectItem value="10">{t('text_summarizer.length_options.10')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
