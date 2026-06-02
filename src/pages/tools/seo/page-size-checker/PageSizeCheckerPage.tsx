// Page Size Checker (seo.page_size_checker) — server-bound (CORS).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PageSizeCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PageSizeCheckerPage({ category, tool }: PageSizeCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function fmtKb(n: number | undefined): string {
  if (typeof n !== 'number') return '—';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('');
  return (
    <ProxyToolShell
      toolId="seo.page_size_checker"
      toolFullSlug={slug}
      testidPrefix="psc"
      canRun={url.trim().length > 0}
      buildInputs={() => ({ url: url.trim() })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="psc-url">{t('page_size_checker.url_label')}</Label>
          <Input id="psc-url" data-testid="psc-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder={t('page_size_checker.url_placeholder')} />
          <p className="text-xs text-muted-foreground">{t('page_size_checker.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const total = outputs.total_bytes as number | undefined;
        const html = outputs.html_bytes as number | undefined;
        const breakdown = (outputs.breakdown as Record<string, number> | undefined) ?? {};
        const requests = outputs.request_count as number | undefined;
        return (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label={t('page_size_checker.total_label')} value={fmtKb(total)} testid="psc-total" />
              <Stat label={t('page_size_checker.html_label')} value={fmtKb(html)} testid="psc-html" />
              <Stat label={t('page_size_checker.requests_label')} value={requests !== undefined ? String(requests) : '—'} testid="psc-requests" />
              <Stat label={t('page_size_checker.assets_label')} value={String(Object.keys(breakdown).length)} testid="psc-assets" />
            </dl>
            {Object.keys(breakdown).length > 0 ? (
              <dl className="rounded-md border bg-muted/20 p-3 text-sm">
                {Object.entries(breakdown).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[120px_1fr] gap-2">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-mono tabular-nums">{fmtKb(v)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
        );
      }}
    />
  );
}

function Stat({ label, value, testid }: { label: string; value: string; testid: string }) {
  return (
    <div className="rounded-md border bg-card px-3 py-3 text-center">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="font-mono text-lg tabular-nums" data-testid={testid}>{value}</dd>
    </div>
  );
}
