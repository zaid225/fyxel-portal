// Handle / Username Availability Checker (social_media.handle_availability_checker).
// Server-bound — third-party API checks for each platform are CORS-restricted.
import { useTranslation } from 'react-i18next';
import { Check, X, AlertCircle } from 'lucide-react';
import { z } from 'zod';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { handleSchema } from '@/lib/schemas/tool-input';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface PlatformResult {
  id: string;
  name: string;
  status: 'available' | 'taken' | 'invalid' | 'unknown';
  profile_url?: string;
  confidence?: 'high' | 'medium';
}

export interface HandleAvailabilityCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function HandleAvailabilityCheckerPage({ category, tool }: HandleAvailabilityCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { handle: string };
const handleAvailabilitySchema = z.object({ handle: handleSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: handleAvailabilitySchema,
    defaultValues: { handle: '' },
  });
  return (
    <ProxyToolShell
      toolId="social_media.handle_availability_checker"
      toolFullSlug={slug}
      testidPrefix="hac"
      canRun={isValid}
      buildInputs={() => ({ handle: getSubmitValues().handle })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="hac-handle" className={cn(errors.handle && 'text-destructive')}>
            {t('handle_availability_checker.handle_label')}
          </Label>
          <div className="flex">
            <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm text-muted-foreground">
              @
            </span>
            <Input
              id="hac-handle"
              data-testid="hac-handle"
              value={values.handle}
              onChange={(e) => setField('handle', e.target.value)}
              placeholder="yourhandle"
              className="rounded-l-none"
              aria-invalid={Boolean(errors.handle) || undefined}
            />
          </div>
          {errors.handle ? (
            <p className="text-[0.8rem] font-medium text-destructive" role="alert" data-testid="hac-handle-error">
              {t(`shell.validation_${errors.handle}`)}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{t('handle_availability_checker.handle_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const results = (outputs.results as PlatformResult[] | undefined) ?? [];
        const available = results.filter((r) => r.status === 'available').length;
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground" data-testid="hac-summary">
              {t('handle_availability_checker.summary', { available, total: results.length })}
            </p>
            <ul className="space-y-1" data-testid="hac-results">
              {results.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2 text-sm"
                  data-testid={`hac-result-${r.id}`}
                >
                  <span className="font-medium">{r.name}</span>
                  <span className="flex items-center gap-2">
                    {r.status === 'available' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                        <Check className="h-4 w-4" />
                        {t('handle_availability_checker.status_available')}
                      </span>
                    ) : r.status === 'taken' ? (
                      <span className="inline-flex items-center gap-1 text-destructive">
                        <X className="h-4 w-4" />
                        {t('handle_availability_checker.status_taken')}
                      </span>
                    ) : r.status === 'invalid' ? (
                      <span className="inline-flex items-center gap-1 text-amber-600">
                        <AlertCircle className="h-4 w-4" />
                        {t('handle_availability_checker.status_invalid')}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">{t('handle_availability_checker.status_unknown')}</span>
                    )}
                    {r.confidence ? (
                      <span className="text-[0.65rem] uppercase tracking-wide text-muted-foreground">
                        {t(`handle_availability_checker.confidence_${r.confidence}`)}
                      </span>
                    ) : null}
                    {r.profile_url ? (
                      <a
                        href={r.profile_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary hover:underline"
                      >
                        {t('handle_availability_checker.view_profile')}
                      </a>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    />
  );
}
