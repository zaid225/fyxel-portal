// Redirect Checker (seo.redirect_checker) — server-bound (CORS).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface RedirectHop { url: string; status: number; location?: string }

export interface RedirectCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function RedirectCheckerPage({ category, tool }: RedirectCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('');
  return (
    <ProxyToolShell
      toolId="seo.redirect_checker"
      toolFullSlug={slug}
      testidPrefix="rc"
      canRun={url.trim().length > 0}
      buildInputs={() => ({ url: url.trim() })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="rc-url">{t('redirect_checker.url_label')}</Label>
          <Input id="rc-url" data-testid="rc-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder={t('redirect_checker.url_placeholder')} />
          <p className="text-xs text-muted-foreground">{t('redirect_checker.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const hops = (outputs.hops as RedirectHop[] | undefined) ?? [];
        const finalUrl = outputs.final_url as string | undefined;
        const totalHops = outputs.hop_count as number | undefined;
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('redirect_checker.summary', { n: totalHops ?? hops.length })}
            </p>
            <ol className="space-y-2" data-testid="rc-chain">
              {hops.map((hop, i) => (
                <li key={i} className="rounded-md border bg-muted/20 p-3 text-sm">
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className={`inline-flex h-5 w-12 items-center justify-center rounded font-semibold ${hop.status >= 300 && hop.status < 400 ? 'bg-amber-500/20 text-amber-700' : hop.status >= 400 ? 'bg-destructive/20 text-destructive' : 'bg-emerald-500/20 text-emerald-700'}`}>
                      {hop.status}
                    </span>
                    <span className="break-all">{hop.url}</span>
                  </div>
                  {hop.location ? (
                    <div className="mt-1 flex items-center gap-1 pl-14 text-xs text-muted-foreground">
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      <span className="break-all">{hop.location}</span>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            {finalUrl ? (
              <div className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
                <p className="text-xs font-semibold uppercase text-emerald-700">{t('redirect_checker.final_label')}</p>
                <p className="mt-1 break-all font-mono text-sm" data-testid="rc-final">{finalUrl}</p>
              </div>
            ) : null}
          </div>
        );
      }}
    />
  );
}
