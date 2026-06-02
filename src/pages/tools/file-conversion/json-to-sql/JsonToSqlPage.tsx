// JsonToSql (file_conversion.json_to_sql).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `[{"id":1,"name":"Alice","email":"a@example.com"},{"id":2,"name":"Bob","email":"b@example.com"}]`;

export interface JsonToSqlPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToSqlPage({ category, tool }: JsonToSqlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.json_to_sql"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="json"
        outputKey="sql"
        defaultValue={DEFAULT}
        i18nNamespace="json_to_sql"
        testidPrefix="jts"
      />
    </ToolPageShell>
  );
}
