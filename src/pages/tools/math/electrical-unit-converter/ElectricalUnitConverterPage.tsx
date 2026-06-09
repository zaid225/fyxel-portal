// Electrical Unit Converter (math.electrical_unit_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'V' }, { value: 'mV' }, { value: 'kV' }, { value: 'MV' }, { value: 'uV' }] as const;

export interface ElectricalUnitConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function ElectricalUnitConverterPage({ category, tool }: ElectricalUnitConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell toolId="math.electrical_unit_converter" toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner} units={UNITS} defaultFrom="V" defaultTo="mV" defaultValue="1"
        i18nNamespace="electrical_unit_converter" testidPrefix="euc" />
    </ToolPageShell>
  );
}
