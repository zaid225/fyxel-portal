// Engineering Unit Converter — Pressure (math.engineering_unit_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'Pa' }, { value: 'kPa' }, { value: 'MPa' }, { value: 'bar' }, { value: 'psi' }, { value: 'atm' }, { value: 'mmHg' }, { value: 'inHg' }] as const;

export interface EngineeringUnitConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function EngineeringUnitConverterPage({ category, tool }: EngineeringUnitConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell toolId="math.engineering_unit_converter" toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner} units={UNITS} defaultFrom="bar" defaultTo="psi" defaultValue="1"
        i18nNamespace="engineering_unit_converter" testidPrefix="enc" />
    </ToolPageShell>
  );
}
