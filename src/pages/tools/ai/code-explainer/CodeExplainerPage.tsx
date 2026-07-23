// Code Explainer (ai.code_explainer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Audience level steers explanation depth (the {audience} prompt slot): a
// beginner needs jargon defined, an expert wants density + edge cases only.
const AUDIENCES = ['beginner', 'intermediate', 'expert'] as const;

export interface CodeExplainerPageProps { category: PublicCategory; tool: PublicTool; }
export default function CodeExplainerPage({ category, tool }: CodeExplainerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [audience, setAudience] = useState<(typeof AUDIENCES)[number]>('intermediate');
  return (
    <AiPromptShell
      toolId="ai.code_explainer"
      toolFullSlug={slug}
      testidPrefix="ce"
      inputLabel={t('code_explainer.code_label')}
      inputPlaceholder={t('code_explainer.code_placeholder')}
      inputHelp={t('code_explainer.code_help')}
      inputRows={14}
      extraInputs={{ audience }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="ce-audience">{t('code_explainer.audience_label', { defaultValue: 'Audience' })}</Label>
          <Select value={audience} onValueChange={(v) => setAudience(v as (typeof AUDIENCES)[number])}>
            <SelectTrigger id="ce-audience" data-testid="ce-audience"><SelectValue /></SelectTrigger>
            <SelectContent>
              {AUDIENCES.map((a) => (
                <SelectItem key={a} value={a}>
                  {t(`code_explainer.audience_options.${a}`, { defaultValue: a })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
