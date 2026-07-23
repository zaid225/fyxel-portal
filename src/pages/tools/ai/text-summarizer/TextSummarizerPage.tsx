// Text Summarizer (ai.text_summarizer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Output format steers the {format} prompt slot.
const FORMATS = ['prose', 'bullets', 'key_points'] as const;

export interface TextSummarizerPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextSummarizerPage({ category, tool }: TextSummarizerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [length, setLength] = useState('3');
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('prose');
  return (
    <AiPromptShell
      toolId="ai.text_summarizer"
      toolFullSlug={slug}
      testidPrefix="ts"
      inputLabel={t('text_summarizer.text_label')}
      inputPlaceholder={t('text_summarizer.text_placeholder')}
      inputHelp={t('text_summarizer.text_help')}
      inputRows={10}
      extraInputs={{ length: Number(length), format }}
      knobs={
        <div className="flex flex-col gap-3 sm:flex-row">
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
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="ts-format">{t('text_summarizer.format_label', { defaultValue: 'Format' })}</Label>
            <Select value={format} onValueChange={(v) => setFormat(v as (typeof FORMATS)[number])}>
              <SelectTrigger id="ts-format" data-testid="ts-format"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FORMATS.map((f) => (
                  <SelectItem key={f} value={f}>{t(`text_summarizer.format_options.${f}`, { defaultValue: f })}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
