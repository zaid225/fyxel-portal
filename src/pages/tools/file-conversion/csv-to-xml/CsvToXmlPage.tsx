// CsvToXml (file_conversion.csv_to_xml).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `id,name
1,Alice
2,Bob`;

export interface CsvToXmlPageProps { category: PublicCategory; tool: PublicTool; }
export default function CsvToXmlPage({ category, tool }: CsvToXmlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.csv_to_xml"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="csv"
        outputKey="xml"
        defaultValue={DEFAULT}
        i18nNamespace="csv_to_xml"
        testidPrefix="ctx"
      />
    </ToolPageShell>
  );
}
