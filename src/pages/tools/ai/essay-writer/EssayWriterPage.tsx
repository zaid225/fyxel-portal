// Essay Writer (ai.essay_writer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface EssayWriterPageProps { category: PublicCategory; tool: PublicTool; }
export default function EssayWriterPage({ category, tool }: EssayWriterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [wordCount, setWordCount] = useState('500');
  return (
    <AiPromptShell
      toolId="ai.essay_writer"
      toolFullSlug={slug}
      testidPrefix="ew"
      inputLabel={t('essay_writer.topic_label')}
      inputPlaceholder={t('essay_writer.topic_placeholder')}
      inputHelp={t('essay_writer.topic_help')}
      inputRows={4}
      extraInputs={{ word_count: Number(wordCount) }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="ew-words">{t('essay_writer.word_count_label')}</Label>
          <Input id="ew-words" data-testid="ew-words" type="number" min={100} max={2000} step={50}
            value={wordCount} onChange={(e) => setWordCount(e.target.value)} />
        </div>
      }
    />
  );
}
