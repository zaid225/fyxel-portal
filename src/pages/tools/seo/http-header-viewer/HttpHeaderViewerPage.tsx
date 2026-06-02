// HTTP Header Viewer (seo.http_header_viewer) — server-bound (CORS).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HttpHeaderViewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function HttpHeaderViewerPage({ category, tool }: HttpHeaderViewerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('');
  return (
    <ProxyToolShell
      toolId="seo.http_header_viewer"
      toolFullSlug={slug}
      testidPrefix="hhv"
      canRun={url.trim().length > 0}
      buildInputs={() => ({ url: url.trim() })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="hhv-url">{t('http_header_viewer.url_label')}</Label>
          <Input id="hhv-url" data-testid="hhv-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder={t('http_header_viewer.url_placeholder')} />
          <p className="text-xs text-muted-foreground">{t('http_header_viewer.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const status = outputs.status as number | undefined;
        const statusText = outputs.status_text as string | undefined;
        const headers = (outputs.headers as Record<string, string> | undefined) ?? {};
        return (
          <div className="space-y-3">
            {status !== undefined ? (
              <div className="text-sm" data-testid="hhv-status">
                <span className="font-mono font-semibold">{status}</span>
                {statusText ? <span className="ml-2 text-muted-foreground">{statusText}</span> : null}
              </div>
            ) : null}
            <dl className="grid grid-cols-1 gap-2 rounded-md border bg-muted/20 p-3 text-sm font-mono">
              {Object.entries(headers).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[160px_1fr] gap-2">
                  <dt className="truncate text-muted-foreground">{k}</dt>
                  <dd className="break-all">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      }}
    />
  );
}
