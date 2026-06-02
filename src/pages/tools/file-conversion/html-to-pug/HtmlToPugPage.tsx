// HtmlToPug (file_conversion.html_to_pug).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { DataTransformShell } from '@/components/tools/DataTransformShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `<div class="card"><h1>Title</h1><p>Body <strong>text</strong>.</p></div>`;

export interface HtmlToPugPageProps { category: PublicCategory; tool: PublicTool; }
export default function HtmlToPugPage({ category, tool }: HtmlToPugPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <DataTransformShell
        toolId="file_conversion.html_to_pug"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={fileConversionRunner}
        inputKey="html"
        outputKey="pug"
        defaultValue={DEFAULT}
        i18nNamespace="html_to_pug"
        testidPrefix="htp"
      />
    </ToolPageShell>
  );
}
