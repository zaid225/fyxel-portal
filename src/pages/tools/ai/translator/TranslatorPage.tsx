// AI Translator (ai.translator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const LANGS = [
  'Spanish', 'French', 'German', 'Portuguese', 'Italian', 'Dutch',
  'Hindi', 'Japanese', 'Chinese (Simplified)', 'Korean', 'Arabic', 'Russian',
  'English',
] as const;

export interface TranslatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TranslatorPage({ category, tool }: TranslatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [targetLang, setTargetLang] = useState('Spanish');
  return (
    <AiPromptShell
      toolId="ai.translator"
      toolFullSlug={slug}
      testidPrefix="tt"
      inputLabel={t('translator.text_label')}
      inputPlaceholder={t('translator.text_placeholder')}
      inputRows={10}
      extraInputs={{ target_lang: targetLang }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="tt-target">{t('translator.target_label')}</Label>
          <Select value={targetLang} onValueChange={setTargetLang}>
            <SelectTrigger id="tt-target" data-testid="tt-target"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LANGS.map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
