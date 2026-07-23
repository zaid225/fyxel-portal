// Content Improver (ai.content_improver).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Editing goal steers the {goal} prompt slot.
const GOALS = ['clarity', 'concision', 'engagement', 'formal'] as const;

export interface ContentImproverPageProps { category: PublicCategory; tool: PublicTool; }
export default function ContentImproverPage({ category, tool }: ContentImproverPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [goal, setGoal] = useState<(typeof GOALS)[number]>('clarity');
  return (
    <AiPromptShell
      toolId="ai.content_improver"
      toolFullSlug={slug}
      testidPrefix="ci"
      inputLabel={t('content_improver.text_label')}
      inputPlaceholder={t('content_improver.text_placeholder')}
      inputHelp={t('content_improver.text_help')}
      inputRows={12}
      extraInputs={{ goal }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="ci-goal">{t('content_improver.goal_label', { defaultValue: 'Goal' })}</Label>
          <Select value={goal} onValueChange={(v) => setGoal(v as (typeof GOALS)[number])}>
            <SelectTrigger id="ci-goal" data-testid="ci-goal"><SelectValue /></SelectTrigger>
            <SelectContent>
              {GOALS.map((g) => (
                <SelectItem key={g} value={g}>{t(`content_improver.goal_options.${g}`, { defaultValue: g })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
