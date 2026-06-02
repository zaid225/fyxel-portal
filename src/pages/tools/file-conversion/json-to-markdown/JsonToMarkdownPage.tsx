// JsonToMarkdown (file_conversion.json_to_markdown).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `{"name":"Nexvert","tools":[{"id":"json_format","cat":"json"},{"id":"csv_to_json","cat":"json"}]}`;

export interface JsonToMarkdownPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToMarkdownPage({ category, tool }: JsonToMarkdownPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.json_to_markdown"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="json"
        outputKey="markdown"
        defaultValue={DEFAULT}
        i18nNamespace="json_to_markdown"
        testidPrefix="jtm"
      />
    </ToolPageShell>
  );
}
