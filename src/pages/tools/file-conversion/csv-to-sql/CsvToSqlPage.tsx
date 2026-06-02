// CsvToSql (file_conversion.csv_to_sql).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `id,name,email
1,Alice,a@example.com
2,Bob,b@example.com`;

export interface CsvToSqlPageProps { category: PublicCategory; tool: PublicTool; }
export default function CsvToSqlPage({ category, tool }: CsvToSqlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.csv_to_sql"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="csv"
        outputKey="sql"
        defaultValue={DEFAULT}
        i18nNamespace="csv_to_sql"
        testidPrefix="cts"
      />
    </ToolPageShell>
  );
}
