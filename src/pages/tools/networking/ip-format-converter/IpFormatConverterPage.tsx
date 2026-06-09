// IP Format Converter (networking.ip_format_converter).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['input', 'dotted_decimal', 'integer', 'hex', 'binary', 'binary_packed'];

export interface IpFormatConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function IpFormatConverterPage({ category, tool }: IpFormatConverterPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="networking.ip_format_converter"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={networkingRunner}
        inputKey="ip"
        defaultValue="192.168.1.1"
        i18nNamespace="ip_format_converter"
        testidPrefix="ipf"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
