// Area Converter page (math.area_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [
  { value: 'm2' }, { value: 'cm2' }, { value: 'mm2' }, { value: 'km2' },
  { value: 'in2' }, { value: 'ft2' }, { value: 'yd2' },
  { value: 'ac' }, { value: 'ha' },
] as const;

export interface AreaConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function AreaConverterPage({ category, tool }: AreaConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.area_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="m2"
        defaultTo="ft2"
        defaultValue="1"
        i18nNamespace="area_converter"
        testidPrefix="ac"
      />
    </ToolPageShell>
  );
}
