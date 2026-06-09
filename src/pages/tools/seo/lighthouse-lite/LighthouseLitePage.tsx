// LighthouseLite (seo.lighthouse_lite) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface LighthouseLitePageProps { category: PublicCategory; tool: PublicTool; }
export default function LighthouseLitePage({ category, tool }: LighthouseLitePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="seo.lighthouse_lite" toolFullSlug={slug} testidPrefix="lighthouse_lite"
      canRun={v.trim().length > 0} buildInputs={() => ({ url: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="lighthouse_lite-in">{t('lighthouse_lite.input_label')}</Label>
        <Input id="lighthouse_lite-in" data-testid="lighthouse_lite-in" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('lighthouse_lite.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('lighthouse_lite.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="lighthouse_lite-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
