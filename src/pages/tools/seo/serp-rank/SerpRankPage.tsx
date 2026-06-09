// SerpRank (seo.serp_rank) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SerpRankPageProps { category: PublicCategory; tool: PublicTool; }
export default function SerpRankPage({ category, tool }: SerpRankPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('');
  const [keyword, setKeyword] = useState('');
  return (
    <ProxyToolShell toolId="seo.serp_rank" toolFullSlug={slug} testidPrefix="serp_rank"
      canRun={url.trim().length > 0 && keyword.trim().length > 0}
      buildInputs={() => ({ url: url.trim(), keyword: keyword.trim() })}
      inputs={<div className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="serp_rank-url">{t('serp_rank.url_label')}</Label>
          <Input id="serp_rank-url" data-testid="serp_rank-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="serp_rank-kw">{t('serp_rank.keyword_label')}</Label>
          <Input id="serp_rank-kw" data-testid="serp_rank-kw" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder={t('serp_rank.keyword_placeholder')} />
        </div>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="serp_rank-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
