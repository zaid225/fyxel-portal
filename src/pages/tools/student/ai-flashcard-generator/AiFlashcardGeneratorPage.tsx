// AI Flashcard Generator (student.ai_flashcard_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface AiFlashcardGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AiFlashcardGeneratorPage({ category, tool }: AiFlashcardGeneratorPageProps) {
  return <ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('10');
  const safeCount = Math.max(3, Math.min(40, Number(count) || 10));
  return (
    <AiPromptShell
      toolId="student.ai_flashcard_generator"
      toolFullSlug={slug}
      testidPrefix="afg"
      inputLabel={t('ai_flashcard_generator.text_label', { defaultValue: 'Paste study notes' })}
      inputPlaceholder={t('ai_flashcard_generator.text_placeholder', { defaultValue: 'Paste notes / reading material…' })}
      inputRows={12}
      extraInputs={{ count: safeCount }}
      knobs={
        <div className="space-y-2 sm:w-1/2">
          <Label htmlFor="afg-count">{t('ai_flashcard_generator.count_label', { defaultValue: 'Number of flashcards (3–40)' })}</Label>
          <Input
            id="afg-count" data-testid="afg-count"
            type="number" min={3} max={40} step={1} value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </div>
      }
    />
  );
}
