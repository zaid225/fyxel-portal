// SqlToCsv (file_conversion.sql_to_csv).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `INSERT INTO users (id, name, email) VALUES (1, 'Alice', 'a@example.com');
INSERT INTO users (id, name, email) VALUES (2, 'Bob', 'b@example.com');`;

export interface SqlToCsvPageProps { category: PublicCategory; tool: PublicTool; }
export default function SqlToCsvPage({ category, tool }: SqlToCsvPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.sql_to_csv"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="sql"
        outputKey="csv"
        defaultValue={DEFAULT}
        i18nNamespace="sql_to_csv"
        testidPrefix="stc"
      />
    </ToolPageShell>
  );
}
