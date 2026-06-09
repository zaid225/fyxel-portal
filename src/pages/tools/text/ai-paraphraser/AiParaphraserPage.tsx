// AI Paraphraser (text.ai_paraphraser).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TONES = ['Standard', 'Fluency', 'Formal', 'Academic', 'Creative', 'Shorten', 'Expand'];

export interface AiParaphraserPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiParaphraserPage({ category, tool }: AiParaphraserPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [tone, setTone] = useState('Standard');
  return (
    <AiPromptShell
      toolId="text.ai_paraphraser"
      toolFullSlug={slug}
      testidPrefix="aip"
      inputLabel={t('ai_paraphraser.text_label', { defaultValue: 'Paste text to rewrite' })}
      inputPlaceholder={t('ai_paraphraser.text_placeholder', { defaultValue: 'Paste the text…' })}
      inputRows={10}
      extraInputs={{ tone }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="aip-tone">{t('ai_paraphraser.tone_label', { defaultValue: 'Tone / mode' })}</Label>
          <Select value={tone} onValueChange={setTone}>
            <SelectTrigger id="aip-tone" data-testid="aip-tone"><SelectValue /></SelectTrigger>
            <SelectContent>{TONES.map((tn) => <SelectItem key={tn} value={tn}>{tn}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
