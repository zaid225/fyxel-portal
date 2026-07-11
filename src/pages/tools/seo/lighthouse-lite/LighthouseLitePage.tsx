// Lighthouse Lite (seo.lighthouse_lite) — server-bound proxy. Static
// heuristic audit (HTML + response headers only) — NOT real Google
// Lighthouse; the backend's `note` disclaimer makes that explicit.
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type CheckStatus = 'pass' | 'warn' | 'fail';
type CheckCategory = 'seo' | 'performance' | 'accessibility' | 'best_practices';
interface LighthouseCheck { id: string; category: CheckCategory; status: CheckStatus; detail: string }

const CATEGORIES: CheckCategory[] = ['seo', 'performance', 'accessibility', 'best_practices'];
const STATUS_VARIANT: Record<CheckStatus, 'default' | 'secondary' | 'destructive'> = {
  pass: 'default',
  warn: 'secondary',
  fail: 'destructive',
};

function scoreColorClass(score: number): string {
  if (score >= 90) return 'text-emerald-600';
  if (score >= 50) return 'text-amber-600';
  return 'text-destructive';
}

export interface LighthouseLitePageProps { category: PublicCategory; tool: PublicTool; }
export default function LighthouseLitePage({ category, tool }: LighthouseLitePageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { url: string };
const lighthouseLiteSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: lighthouseLiteSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="seo.lighthouse_lite"
      toolFullSlug={slug}
      testidPrefix="lighthouse_lite"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="lighthouse_lite-in"
            labelKey="lighthouse_lite.input_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="lighthouse_lite-in"
            placeholder={t('lighthouse_lite.input_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('lighthouse_lite.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const score = outputs.score as number | undefined;
        const checks = (outputs.checks as LighthouseCheck[] | undefined) ?? [];
        const note = outputs.note as string | undefined;
        return (
          <div className="space-y-5">
            {score !== undefined ? (
              <div className="flex items-center gap-4 rounded-md border bg-muted/20 p-4">
                <div>
                  <p className={`font-mono text-5xl font-bold tabular-nums ${scoreColorClass(score)}`} data-testid="lighthouse_lite-score">
                    {score}
                  </p>
                  <p className="text-xs text-muted-foreground">{t('lighthouse_lite.score_suffix')}</p>
                </div>
              </div>
            ) : null}
            {CATEGORIES.map((cat) => {
              const rows = checks.filter((c) => c.category === cat);
              if (rows.length === 0) return null;
              return (
                <div key={cat}>
                  <h3 className="mb-2 text-sm font-medium">{t(`lighthouse_lite.category_${cat}`)}</h3>
                  <div className="overflow-x-auto rounded-md border">
                    <Table data-testid={`lighthouse_lite-checks-${cat}`}>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t('lighthouse_lite.col_check')}</TableHead>
                          <TableHead>{t('lighthouse_lite.col_status')}</TableHead>
                          <TableHead>{t('lighthouse_lite.col_detail')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {rows.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell className="font-mono text-xs">{c.id}</TableCell>
                            <TableCell>
                              <Badge variant={STATUS_VARIANT[c.status]}>{t(`lighthouse_lite.status_${c.status}`)}</Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">{c.detail}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              );
            })}
            {note ? (
              <Alert variant="default" data-testid="lighthouse_lite-note">
                <AlertDescription className="text-xs">{note}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        );
      }}
    />
  );
}
