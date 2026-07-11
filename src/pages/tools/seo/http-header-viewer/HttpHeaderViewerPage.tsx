// HTTP Header Viewer (seo.http_header_viewer) — server-bound (CORS).
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { UrlInputField } from '@/components/tools/UrlInputField';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { toolUrlSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface HttpHeaderViewerPageProps { category: PublicCategory; tool: PublicTool; }
export default function HttpHeaderViewerPage({ category, tool }: HttpHeaderViewerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function statusVariant(status: number): 'default' | 'secondary' | 'destructive' {
  if (status >= 200 && status < 300) return 'default';
  if (status >= 300 && status < 400) return 'secondary';
  return 'destructive';
}

type FormValues = { url: string };
const httpHeaderViewerSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: httpHeaderViewerSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="seo.http_header_viewer"
      toolFullSlug={slug}
      testidPrefix="hhv"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="hhv-url"
            labelKey="http_header_viewer.url_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="hhv-url"
            placeholder={t('http_header_viewer.url_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('http_header_viewer.url_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const status = outputs.status as number | undefined;
        const statusText = outputs.status_text as string | undefined;
        const finalUrl = outputs.final_url as string | undefined;
        const requestedUrl = outputs.url as string | undefined;
        const headers = (outputs.headers as Record<string, string> | undefined) ?? {};
        return (
          <div className="space-y-4">
            {status !== undefined ? (
              <div className="flex flex-wrap items-center gap-3" data-testid="hhv-summary">
                <Badge variant={statusVariant(status)} className="text-base" data-testid="hhv-status">
                  {status}{statusText ? ` ${statusText}` : ''}
                </Badge>
              </div>
            ) : null}
            {finalUrl && finalUrl !== requestedUrl ? (
              <p className="break-all text-xs text-muted-foreground" data-testid="hhv-final-url">
                {t('http_header_viewer.final_url_label')}: {finalUrl}
              </p>
            ) : null}
            <div>
              <h3 className="mb-2 text-sm font-medium">{t('http_header_viewer.headers_heading')}</h3>
              <div className="overflow-x-auto rounded-md border">
                <Table data-testid="hhv-headers">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('http_header_viewer.col_header')}</TableHead>
                      <TableHead>{t('http_header_viewer.col_value')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {Object.entries(headers).map(([k, v]) => (
                      <TableRow key={k}>
                        <TableCell className="font-mono text-xs">{k}</TableCell>
                        <TableCell className="break-all text-xs text-muted-foreground">{v}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          </div>
        );
      }}
    />
  );
}
