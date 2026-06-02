// Indian Phone Formatter (india.phone_formatter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { indiaRunner } from '@/lib/runners/india-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['input', 'digits', 'international', 'international_compact', 'international_dashed', 'domestic', 'e164', 'operator_circle'];

export interface PhoneFormatterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PhoneFormatterPage({ category, tool }: PhoneFormatterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="india.phone_formatter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={indiaRunner}
        inputKey="phone"
        defaultValue="+91 98765 43210"
        i18nNamespace="phone_formatter"
        testidPrefix="phf"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
