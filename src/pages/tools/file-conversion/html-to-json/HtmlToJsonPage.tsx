// HtmlToJson (file_conversion.html_to_json).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `<div class="card"><h1>Title</h1><p>Body text.</p></div>`;

export interface HtmlToJsonPageProps { category: PublicCategory; tool: PublicTool; }
export default function HtmlToJsonPage({ category, tool }: HtmlToJsonPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.html_to_json"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="html"
        outputKey="json"
        defaultValue={DEFAULT}
        i18nNamespace="html_to_json"
        testidPrefix="htj"
      />
    </ToolPageShell>
  );
}
