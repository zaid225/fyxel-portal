// PAN Validator page (india.pan_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['input', 'prefix', 'entity_type_code', 'entity_type', 'surname_initial', 'serial', 'check_char'];

export interface PanValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function PanValidatorPage({ category, tool }: PanValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.pan_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="pan"
        defaultValue="ABCPK1234E"
        i18nNamespace="pan_validator"
        testidPrefix="pv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
