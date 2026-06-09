// HtmlToYaml (file_conversion.html_to_yaml).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `<div class="card"><h1>Title</h1><p>Body text.</p></div>`;

export interface HtmlToYamlPageProps { category: PublicCategory; tool: PublicTool; }
export default function HtmlToYamlPage({ category, tool }: HtmlToYamlPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.html_to_yaml"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="html"
        outputKey="yaml"
        defaultValue={DEFAULT}
        i18nNamespace="html_to_yaml"
        testidPrefix="hty"
      />
    </ToolPageShell>
  );
}
