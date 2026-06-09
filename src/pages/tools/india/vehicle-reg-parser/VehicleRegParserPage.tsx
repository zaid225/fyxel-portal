// Indian Vehicle Registration Parser (india.vehicle_reg_parser).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['plate', 'format', 'state_code', 'state_name', 'district_code', 'series', 'serial_number', 'registration_year', 'vehicle_category_hint', 'formatted'];

export interface VehicleRegParserPageProps { category: PublicCategory; tool: PublicTool; }
export default function VehicleRegParserPage({ category, tool }: VehicleRegParserPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.vehicle_reg_parser"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="plate"
        defaultValue="MH 12 AB 1234"
        i18nNamespace="vehicle_reg_parser"
        testidPrefix="vrp"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
