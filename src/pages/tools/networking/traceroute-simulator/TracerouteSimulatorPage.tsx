// TracerouteSimulator (networking.traceroute_simulator) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface TracerouteSimulatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TracerouteSimulatorPage({ category, tool }: TracerouteSimulatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="networking.traceroute_simulator" toolFullSlug={slug} testidPrefix="traceroute_simulator"
      canRun={v.trim().length > 0} buildInputs={() => ({ host: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="traceroute_simulator-in">{t('traceroute_simulator.input_label')}</Label>
        <Input id="traceroute_simulator-in" data-testid="traceroute_simulator-in" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('traceroute_simulator.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('traceroute_simulator.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="traceroute_simulator-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
