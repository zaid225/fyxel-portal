// AI Essay Paraphraser (student.ai_essay_paraphraser).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TONES = ['Neutral-academic', 'Formal', 'Concise', 'Persuasive', 'Plain English'];

export interface AiEssayParaphraserPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiEssayParaphraserPage({ category, tool }: AiEssayParaphraserPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [tone, setTone] = useState('Neutral-academic');
  return (
    <AiPromptShell
      toolId="student.ai_essay_paraphraser"
      toolFullSlug={slug}
      testidPrefix="aep"
      inputLabel={t('ai_essay_paraphraser.text_label', { defaultValue: 'Paste essay or paragraph' })}
      inputPlaceholder={t('ai_essay_paraphraser.text_placeholder', { defaultValue: 'Paste the passage to paraphrase…' })}
      inputRows={12}
      extraInputs={{ tone }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="aep-tone">{t('ai_essay_paraphraser.tone_label', { defaultValue: 'Academic tone' })}</Label>
          <Select value={tone} onValueChange={setTone}>
            <SelectTrigger id="aep-tone" data-testid="aep-tone"><SelectValue /></SelectTrigger>
            <SelectContent>{TONES.map((tn) => <SelectItem key={tn} value={tn}>{tn}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
