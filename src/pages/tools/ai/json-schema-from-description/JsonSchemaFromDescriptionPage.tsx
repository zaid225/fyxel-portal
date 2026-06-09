// AI JSON Schema From Description (ai.json_schema_from_description).
import { useTranslation } from 'react-i18next';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { AiPromptShell } from '@/components/tools/AiPromptShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface JsonSchemaFromDescriptionPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonSchemaFromDescriptionPage({ category, tool }: JsonSchemaFromDescriptionPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  return (
    <AiPromptShell
      toolId="ai.json_schema_from_description"
      toolFullSlug={slug}
      testidPrefix="jsd"
      inputLabel={t('json_schema_from_description.description_label')}
      inputPlaceholder={t('json_schema_from_description.description_placeholder')}
      inputHelp={t('json_schema_from_description.description_help')}
      inputRows={8}
    />
  );
}
