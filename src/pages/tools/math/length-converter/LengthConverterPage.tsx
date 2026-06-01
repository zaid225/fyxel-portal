// Length Converter page (math.length_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [
  { value: 'm' }, { value: 'cm' }, { value: 'mm' }, { value: 'km' },
  { value: 'in' }, { value: 'ft' }, { value: 'yd' }, { value: 'mi' },
  { value: 'nm' }, { value: 'um' },
] as const;

export interface LengthConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function LengthConverterPage({ category, tool }: LengthConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.length_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="m"
        defaultTo="ft"
        defaultValue="1"
        i18nNamespace="length_converter"
        testidPrefix="lc"
      />
    </ToolPageShell>
  );
}
