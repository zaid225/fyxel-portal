// XmlToYaml (file_conversion.xml_to_yaml).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `<?xml version="1.0"?>
<config>
  <name>Nexvert</name>
  <tools>
    <tool>json_format</tool>
    <tool>csv_to_json</tool>
  </tools>
</config>`;

export interface XmlToYamlPageProps { category: PublicCategory; tool: PublicTool; }
export default function XmlToYamlPage({ category, tool }: XmlToYamlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.xml_to_yaml"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="xml"
        outputKey="yaml"
        defaultValue={DEFAULT}
        i18nNamespace="xml_to_yaml"
        testidPrefix="xty"
      />
    </ToolPageShell>
  );
}
