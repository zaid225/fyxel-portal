// Weight Converter page (math.weight_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [
  { value: 'g' }, { value: 'kg' }, { value: 'mg' }, { value: 't' },
  { value: 'lb' }, { value: 'oz' }, { value: 'st' },
] as const;

export interface WeightConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function WeightConverterPage({ category, tool }: WeightConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.weight_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="kg"
        defaultTo="lb"
        defaultValue="1"
        i18nNamespace="weight_converter"
        testidPrefix="wc"
      />
    </ToolPageShell>
  );
}
