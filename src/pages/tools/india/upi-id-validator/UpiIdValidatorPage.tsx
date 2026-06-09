// UPI ID Validator (india.upi_id_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['upi_id', 'handle', 'psp', 'psp_name', 'handle_type', 'is_known_psp'];

export interface UpiIdValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function UpiIdValidatorPage({ category, tool }: UpiIdValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.upi_id_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="upi_id"
        defaultValue="user@oksbi"
        i18nNamespace="upi_id_validator"
        testidPrefix="upi"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
