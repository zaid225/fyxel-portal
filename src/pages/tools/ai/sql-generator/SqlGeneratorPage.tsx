// AI SQL Generator (ai.sql_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DIALECTS = ['standard', 'postgres', 'mysql', 'sqlite', 'mssql', 'oracle', 'bigquery', 'snowflake'];

export interface SqlGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SqlGeneratorPage({ category, tool }: SqlGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [dialect, setDialect] = useState('postgres');
  return (
    <AiPromptShell
      toolId="ai.sql_generator"
      toolFullSlug={slug}
      testidPrefix="sg"
      inputLabel={t('sql_generator.request_label')}
      inputPlaceholder={t('sql_generator.request_placeholder')}
      inputHelp={t('sql_generator.request_help')}
      inputRows={6}
      extraInputs={{ dialect }}
      knobs={
        <div className="space-y-2 sm:w-1/3">
          <Label htmlFor="sg-dialect">{t('sql_generator.dialect_label')}</Label>
          <Select value={dialect} onValueChange={setDialect}>
            <SelectTrigger id="sg-dialect" data-testid="sg-dialect"><SelectValue /></SelectTrigger>
            <SelectContent>{DIALECTS.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      }
    />
  );
}
