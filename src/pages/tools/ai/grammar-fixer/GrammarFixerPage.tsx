// AI Grammar Fixer (ai.grammar_fixer).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Spelling convention steers the {dialect} prompt slot: keep as-is, or convert.
const DIALECTS = ['auto', 'us', 'uk'] as const;

export interface GrammarFixerPageProps { category: PublicCategory; tool: PublicTool; }
export default function GrammarFixerPage({ category, tool }: GrammarFixerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [dialect, setDialect] = useState<(typeof DIALECTS)[number]>('auto');
  return (
    <AiPromptShell
      toolId="ai.grammar_fixer"
      toolFullSlug={slug}
      testidPrefix="gf"
      inputLabel={t('grammar_fixer.text_label')}
      inputPlaceholder={t('grammar_fixer.text_placeholder')}
      inputHelp={t('grammar_fixer.text_help')}
      inputRows={10}
      extraInputs={{ dialect }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="gf-dialect">{t('grammar_fixer.dialect_label', { defaultValue: 'Spelling' })}</Label>
          <Select value={dialect} onValueChange={(v) => setDialect(v as (typeof DIALECTS)[number])}>
            <SelectTrigger id="gf-dialect" data-testid="gf-dialect"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DIALECTS.map((d) => (
                <SelectItem key={d} value={d}>{t(`grammar_fixer.dialect_options.${d}`, { defaultValue: d })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      }
    />
  );
}
