// CIN Validator page (india.cin_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['cin', 'listing', 'industry_code', 'state_code', 'year_of_incorporation', 'ownership_code', 'ownership_name', 'registration_number'];

export interface CinValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CinValidatorPage({ category, tool }: CinValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.cin_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="cin"
        defaultValue="U72200KA2010PTC053989"
        i18nNamespace="cin_validator"
        testidPrefix="cinv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
