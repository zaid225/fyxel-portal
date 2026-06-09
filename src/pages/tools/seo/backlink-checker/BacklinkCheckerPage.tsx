// BacklinkChecker (seo.backlink_checker) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface BacklinkCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function BacklinkCheckerPage({ category, tool }: BacklinkCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="seo.backlink_checker" toolFullSlug={slug} testidPrefix="backlink_checker"
      canRun={v.trim().length > 0} buildInputs={() => ({ url: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="backlink_checker-in">{t('backlink_checker.input_label')}</Label>
        <Input id="backlink_checker-in" data-testid="backlink_checker-in" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('backlink_checker.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('backlink_checker.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="backlink_checker-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
