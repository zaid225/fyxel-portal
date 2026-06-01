// GST (GSTIN) Validator page (india.gst_validator).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['input', 'state_code', 'state', 'pan', 'entity_number', 'checksum', 'expected_checksum', 'checksum_ok'];

export interface GstValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GstValidatorPage({ category, tool }: GstValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.gst_validator"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="gstin"
        defaultValue="27AAPFU0939F1ZV"
        i18nNamespace="gst_validator"
        testidPrefix="gv"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
