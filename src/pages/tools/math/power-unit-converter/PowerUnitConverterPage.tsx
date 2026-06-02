// Power Unit Converter (math.power_unit_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'W' }, { value: 'mW' }, { value: 'kW' }, { value: 'MW' }, { value: 'GW' }, { value: 'hp' }, { value: 'BTU_per_hour' }, { value: 'kcal_per_hour' }] as const;

export interface PowerUnitConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PowerUnitConverterPage({ category, tool }: PowerUnitConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell toolId="math.power_unit_converter" toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner} units={UNITS} defaultFrom="kW" defaultTo="hp" defaultValue="1"
        i18nNamespace="power_unit_converter" testidPrefix="puc" />
    </ToolPageShell>
  );
}
