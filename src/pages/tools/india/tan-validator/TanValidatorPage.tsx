// TAN Validator page (india.tan_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['tan', 'city_code', 'first_letter_of_name', 'serial', 'check_letter'];

export interface TanValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TanValidatorPage({ category, tool }: TanValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.tan_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="tan"
        defaultValue="PUNE12345C"
        i18nNamespace="tan_validator"
        testidPrefix="tanv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
