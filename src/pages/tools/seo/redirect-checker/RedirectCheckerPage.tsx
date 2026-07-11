// Redirect Checker (seo.redirect_checker) — server-bound (CORS).
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { z } from 'zod';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface RedirectHop { url: string; status: number; location?: string }

export interface RedirectCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function RedirectCheckerPage({ category, tool }: RedirectCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { url: string };
const redirectCheckerSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: redirectCheckerSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="seo.redirect_checker"
      toolFullSlug={slug}
      testidPrefix="rc"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="rc-url"
            labelKey="redirect_checker.url_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="rc-url"
            placeholder={t('redirect_checker.url_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('redirect_checker.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const hops = (outputs.hops as RedirectHop[] | undefined) ?? [];
        const finalUrl = outputs.final_url as string | undefined;
        const totalHops = outputs.hop_count as number | undefined;
        const truncated = Boolean(outputs.truncated);
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('redirect_checker.summary', { n: totalHops ?? hops.length })}
            </p>
            <ol className="space-y-2" data-testid="rc-chain">
              {hops.map((hop, i) => (
                <li key={i} className="rounded-md border bg-muted/20 p-3 text-sm">
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground"
                      data-testid={`rc-hop-index-${i}`}
                    >
                      {i + 1}
                    </span>
                    <span className={`inline-flex h-5 w-12 items-center justify-center rounded font-semibold ${hop.status >= 300 && hop.status < 400 ? 'bg-amber-500/20 text-amber-700' : hop.status >= 400 ? 'bg-destructive/20 text-destructive' : 'bg-emerald-500/20 text-emerald-700'}`}>
                      {hop.status}
                    </span>
                    <span className="break-all">{hop.url}</span>
                  </div>
                  {hop.location ? (
                    <div className="mt-1 flex items-center gap-1 pl-9 text-xs text-muted-foreground">
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      <span className="break-all">{hop.location}</span>
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            {truncated ? (
              <Alert variant="default" data-testid="rc-truncated">
                <AlertDescription className="text-xs">{t('redirect_checker.truncated_note')}</AlertDescription>
              </Alert>
            ) : null}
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
