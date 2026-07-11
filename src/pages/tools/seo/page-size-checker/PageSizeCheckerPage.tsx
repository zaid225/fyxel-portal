// Page Size Checker (seo.page_size_checker) — server-bound (CORS).
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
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

// breakdown values are sub-resource REFERENCE COUNTS (regex-counted <script>/
// <link rel=stylesheet>/<img>/<iframe>/<source|video> tags), not byte sizes —
// rendered as plain counts, and each key maps to a translated row label.
const BREAKDOWN_LABEL_KEYS: Record<string, string> = {
  scripts: 'page_size_checker.breakdown_scripts',
  stylesheets: 'page_size_checker.breakdown_stylesheets',
  images: 'page_size_checker.breakdown_images',
  iframes: 'page_size_checker.breakdown_iframes',
  media: 'page_size_checker.breakdown_media',
};

type FormValues = { url: string };
const pageSizeCheckerSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: pageSizeCheckerSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="seo.page_size_checker"
      toolFullSlug={slug}
      testidPrefix="psc"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="psc-url"
            labelKey="page_size_checker.url_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="psc-url"
            placeholder={t('page_size_checker.url_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('page_size_checker.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const total = outputs.total_bytes as number | undefined;
        const html = outputs.html_bytes as number | undefined;
        const breakdown = (outputs.breakdown as Record<string, number> | undefined) ?? {};
        const requests = outputs.request_count as number | undefined;
        const truncated = Boolean(outputs.truncated);
        return (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label={t('page_size_checker.total_label')} value={fmtKb(total)} testid="psc-total" />
              <Stat label={t('page_size_checker.html_label')} value={fmtKb(html)} testid="psc-html" />
              <Stat label={t('page_size_checker.requests_label')} value={requests !== undefined ? String(requests) : '—'} testid="psc-requests" />
              <Stat label={t('page_size_checker.assets_label')} value={String(Object.keys(breakdown).length)} testid="psc-assets" />
            </dl>
            {truncated ? (
              <Alert variant="default" data-testid="psc-truncated">
                <AlertDescription className="text-xs">{t('page_size_checker.truncated_note')}</AlertDescription>
              </Alert>
            ) : null}
            {Object.keys(breakdown).length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium">{t('page_size_checker.breakdown_heading')}</h3>
                <div className="overflow-x-auto rounded-md border">
                  <Table data-testid="psc-breakdown">
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('page_size_checker.col_type')}</TableHead>
                        <TableHead>{t('page_size_checker.col_count')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {Object.entries(breakdown).map(([k, v]) => (
                        <TableRow key={k}>
                          <TableCell className="text-sm">{t(BREAKDOWN_LABEL_KEYS[k] ?? k, { defaultValue: k })}</TableCell>
                          <TableCell className="font-mono text-xs tabular-nums">{v}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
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
