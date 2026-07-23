// Essay Writer (ai.essay_writer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Essay style steers the {tone} prompt slot.
const STYLES = ['analytical', 'academic', 'persuasive', 'narrative', 'expository', 'informative'] as const;

export interface EssayWriterPageProps { category: PublicCategory; tool: PublicTool; }
export default function EssayWriterPage({ category, tool }: EssayWriterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [wordCount, setWordCount] = useState('500');
  const [tone, setTone] = useState<(typeof STYLES)[number]>('analytical');
  return (
    <AiPromptShell
      toolId="ai.essay_writer"
      toolFullSlug={slug}
      testidPrefix="ew"
      inputLabel={t('essay_writer.topic_label')}
      inputPlaceholder={t('essay_writer.topic_placeholder')}
      inputHelp={t('essay_writer.topic_help')}
      inputRows={4}
      extraInputs={{ word_count: Number(wordCount), tone }}
      knobs={
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="ew-words">{t('essay_writer.word_count_label')}</Label>
            <Input id="ew-words" data-testid="ew-words" type="number" min={100} max={2000} step={50}
              value={wordCount} onChange={(e) => setWordCount(e.target.value)} />
          </div>
          <div className="space-y-2 sm:w-1/3">
            <Label htmlFor="ew-tone">{t('essay_writer.tone_label', { defaultValue: 'Style' })}</Label>
            <Select value={tone} onValueChange={(v) => setTone(v as (typeof STYLES)[number])}>
              <SelectTrigger id="ew-tone" data-testid="ew-tone"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STYLES.map((s) => (
                  <SelectItem key={s} value={s}>{t(`essay_writer.tone_options.${s}`, { defaultValue: s })}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      }
    />
  );
}
