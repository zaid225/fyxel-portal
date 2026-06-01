// Volume Converter page (math.volume_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { UnitConverterShell } from '@/components/tools/UnitConverterShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = [
  { value: 'l' }, { value: 'ml' }, { value: 'm3' },
  { value: 'gal-us' }, { value: 'gal-uk' }, { value: 'pt' }, { value: 'qt' },
  { value: 'cup' }, { value: 'floz' }, { value: 'tbsp' }, { value: 'tsp' },
] as const;

export interface VolumeConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function VolumeConverterPage({ category, tool }: VolumeConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <UnitConverterShell
        toolId="math.volume_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={mathRunner}
        units={UNITS}
        defaultFrom="l"
        defaultTo="gal-us"
        defaultValue="1"
        i18nNamespace="volume_converter"
        testidPrefix="vc"
      />
    </ToolPageShell>
  );
}
