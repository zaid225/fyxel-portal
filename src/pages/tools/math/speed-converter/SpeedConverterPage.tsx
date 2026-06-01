// Speed Converter page (math.speed_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [{ value: 'mps' }, { value: 'kmh' }, { value: 'mph' }, { value: 'knot' }, { value: 'fps' }] as const;

export interface SpeedConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function SpeedConverterPage({ category, tool }: SpeedConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.speed_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="kmh"
        defaultTo="mph"
        defaultValue="100"
        i18nNamespace="speed_converter"
        testidPrefix="sc"
      />
    </ToolPageShell>
  );
}
