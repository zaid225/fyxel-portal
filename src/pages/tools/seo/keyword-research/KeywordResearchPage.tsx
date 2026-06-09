// KeywordResearch (seo.keyword_research) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface KeywordResearchPageProps { category: PublicCategory; tool: PublicTool; }
export default function KeywordResearchPage({ category, tool }: KeywordResearchPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="seo.keyword_research" toolFullSlug={slug} testidPrefix="keyword_research"
      canRun={v.trim().length > 0} buildInputs={() => ({ seed: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="keyword_research-in">{t('keyword_research.input_label')}</Label>
        <Input id="keyword_research-in" data-testid="keyword_research-in" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('keyword_research.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('keyword_research.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="keyword_research-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
