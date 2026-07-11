// HsnCodeSearch (india.hsn_code_search) — server-bound proxy against the
// bundled GST HSN/SAC dataset.
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { ToolInputFooter } from '@/components/tools/ToolInputFooter';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { makeTextSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface HsnResult { code: string; description: string; gst_rate?: number }

const QUERY_MAX = 100;

export interface HsnCodeSearchPageProps { category: PublicCategory; tool: PublicTool; }
export default function HsnCodeSearchPage({ category, tool }: HsnCodeSearchPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { query: string };
const hsnSchema = z.object({ query: makeTextSchema({ max: QUERY_MAX }) });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: hsnSchema,
    defaultValues: { query: '' },
  });
  return (
    <ProxyToolShell
      toolId="india.hsn_code_search"
      toolFullSlug={slug}
      testidPrefix="hsn_code_search"
      canRun={isValid}
      buildInputs={() => ({ query: getSubmitValues().query })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="hsn_code_search-in">{t('hsn_code_search.input_label')}</Label>
          <Input
            id="hsn_code_search-in"
            data-testid="hsn_code_search-in"
            value={values.query}
            onChange={(e) => setField('query', e.target.value)}
            placeholder={t('hsn_code_search.input_placeholder')}
            aria-invalid={Boolean(errors.query) || undefined}
          />
          <ToolInputFooter value={values.query} max={QUERY_MAX} errorKey={errors.query} testidPrefix="hsn_code_search" />
          <p className="text-xs text-muted-foreground">{t('hsn_code_search.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const results = (outputs.results as HsnResult[] | undefined) ?? [];
        const count = (outputs.count as number | undefined) ?? results.length;
        if (results.length === 0) {
          return (
            <p className="text-sm text-muted-foreground" data-testid="hsn_code_search-empty">
              {t('hsn_code_search.no_matches')}
            </p>
          );
        }
        return (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground" data-testid="hsn_code_search-count">
              {t('hsn_code_search.result_summary', { count })}
            </p>
            <div className="overflow-x-auto rounded-md border">
              <Table data-testid="hsn_code_search-table">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('hsn_code_search.col_code')}</TableHead>
                    <TableHead>{t('hsn_code_search.col_description')}</TableHead>
                    <TableHead>{t('hsn_code_search.col_gst_rate')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((r) => (
                    <TableRow key={r.code}>
                      <TableCell className="font-mono text-xs">{r.code}</TableCell>
                      <TableCell className="text-xs">{r.description}</TableCell>
                      <TableCell className="text-xs tabular-nums">{r.gst_rate !== undefined ? `${r.gst_rate}%` : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        );
      }}
    />
  );
}
