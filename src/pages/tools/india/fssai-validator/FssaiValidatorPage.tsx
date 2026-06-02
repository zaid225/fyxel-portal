// FSSAI License Validator page (india.fssai_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['fssai', 'license_category', 'issue_year', 'state_code', 'unit_type_code', 'serial'];

export interface FssaiValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FssaiValidatorPage({ category, tool }: FssaiValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.fssai_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="fssai"
        defaultValue="10012345678901"
        i18nNamespace="fssai_validator"
        testidPrefix="fssaiv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
