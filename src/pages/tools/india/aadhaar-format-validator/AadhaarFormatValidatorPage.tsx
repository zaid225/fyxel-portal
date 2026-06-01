// Aadhaar Format Validator page (india.aadhaar_format_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['input', 'formatted', 'checksum_ok'];

export interface AadhaarFormatValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function AadhaarFormatValidatorPage({ category, tool }: AadhaarFormatValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.aadhaar_format_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="aadhaar"
        defaultValue="234123412346"
        i18nNamespace="aadhaar_format_validator"
        testidPrefix="afv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
