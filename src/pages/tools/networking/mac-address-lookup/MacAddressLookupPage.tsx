// MAC Address Lookup (networking.mac_address_lookup).
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ValidatorShell } from '@/components/tools/ValidatorShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const KEYS = ['mac', 'oui', 'nic_specific', 'vendor', 'is_multicast', 'is_unicast', 'is_locally_administered', 'is_globally_unique'];

export interface MacAddressLookupPageProps { category: PublicCategory; tool: PublicTool; }
export default function MacAddressLookupPage({ category, tool }: MacAddressLookupPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <ValidatorShell
        toolId="networking.mac_address_lookup"
        toolFullSlug={`/tools/${category.slug}/${tool.slug}`}
        runner={networkingRunner}
        inputKey="mac"
        defaultValue="00:1B:21:00:00:00"
        i18nNamespace="mac_address_lookup"
        testidPrefix="mal"
        resultKeys={KEYS}
      />
    </ToolPageShell>
  );
}
