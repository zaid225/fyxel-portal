// Data Size Converter page (math.data_size_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [
  { value: 'b' },
  { value: 'kb' }, { value: 'mb' }, { value: 'gb' }, { value: 'tb' }, { value: 'pb' },
  { value: 'kib' }, { value: 'mib' }, { value: 'gib' }, { value: 'tib' }, { value: 'pib' },
] as const;

export interface DataSizeConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function DataSizeConverterPage({ category, tool }: DataSizeConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.data_size_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="mb"
        defaultTo="mib"
        defaultValue="1"
        i18nNamespace="data_size_converter"
        testidPrefix="dsc"
      />
    </ToolPageShell>
  );
}
