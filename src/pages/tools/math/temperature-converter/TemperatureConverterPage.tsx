// Temperature Converter page (math.temperature_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'c' }, { value: 'f' }, { value: 'k' }, { value: 'r' }] as const;

export interface TemperatureConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TemperatureConverterPage({ category, tool }: TemperatureConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.temperature_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="c"
        defaultTo="f"
        defaultValue="100"
        i18nNamespace="temperature_converter"
        testidPrefix="tc"
      />
    </ToolPageShell>
  );
}
