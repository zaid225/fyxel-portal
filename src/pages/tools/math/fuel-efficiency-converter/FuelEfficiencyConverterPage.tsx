// Fuel Efficiency Converter (math.fuel_efficiency_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'mpg_us' }, { value: 'mpg_imp' }, { value: 'kmpl' }, { value: 'L_per_100km' }] as const;

export interface FuelEfficiencyConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function FuelEfficiencyConverterPage({ category, tool }: FuelEfficiencyConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell toolId="math.fuel_efficiency_converter" toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner} units={UNITS} defaultFrom="mpg_us" defaultTo="kmpl" defaultValue="30"
        i18nNamespace="fuel_efficiency_converter" testidPrefix="fec" />
    </ToolPageShell>
  );
}
