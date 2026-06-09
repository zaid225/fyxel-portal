// HsnCodeSearch (india.hsn_code_search) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HsnCodeSearchPageProps { category: PublicCategory; tool: PublicTool; }
export default function HsnCodeSearchPage({ category, tool }: HsnCodeSearchPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="india.hsn_code_search" toolFullSlug={slug} testidPrefix="hsn_code_search"
      canRun={v.trim().length > 0} buildInputs={() => ({ query: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="hsn_code_search-in">{t('hsn_code_search.input_label')}</Label>
        <Input id="hsn_code_search-in" data-testid="hsn_code_search-in" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('hsn_code_search.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('hsn_code_search.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="hsn_code_search-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
