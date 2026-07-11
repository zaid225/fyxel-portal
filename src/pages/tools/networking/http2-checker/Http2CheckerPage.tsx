// Http2Checker (networking.http2_checker) — server-bound proxy. Workers'
// fetch() cannot expose the negotiated ALPN protocol, so this is
// evidence-based inference (alt-svc + server header + HTTPS-ness), not a
// direct HTTP/2 measurement — the backend's `note` disclaimer makes that
// explicit.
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

interface Http2Evidence { signal: string; value: string; meaning: string }

export interface Http2CheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function Http2CheckerPage({ category, tool }: Http2CheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { url: string };
const http2CheckerSchema = z.object({ url: toolUrlSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: http2CheckerSchema,
    defaultValues: { url: '' },
  });
  return (
    <ProxyToolShell
      toolId="networking.http2_checker"
      toolFullSlug={slug}
      testidPrefix="http2_checker"
      canRun={isValid}
      buildInputs={() => ({ url: getSubmitValues().url })}
      inputs={
        <div className="space-y-2">
          <UrlInputField
            id="http2_checker-in"
            labelKey="http2_checker.input_label"
            value={values.url}
            onChange={(v) => setField('url', v)}
            errorKey={errors.url}
            testid="http2_checker-in"
            placeholder={t('http2_checker.input_placeholder')}
          />
          <p className="text-xs text-muted-foreground">{t('http2_checker.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const verdict = outputs.verdict as 'likely' | 'unknown' | undefined;
        const evidence = (outputs.evidence as Http2Evidence[] | undefined) ?? [];
        const note = outputs.note as string | undefined;
        return (
          <div className="space-y-4">
            {verdict ? (
              <div data-testid="http2_checker-verdict">
                <Badge variant={verdict === 'likely' ? 'default' : 'secondary'} className="text-sm">
                  {t(`http2_checker.verdict_${verdict}`)}
                </Badge>
              </div>
            ) : null}
            {evidence.length > 0 ? (
              <div className="overflow-x-auto rounded-md border">
                <Table data-testid="http2_checker-evidence">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('http2_checker.col_signal')}</TableHead>
                      <TableHead>{t('http2_checker.col_value')}</TableHead>
                      <TableHead>{t('http2_checker.col_meaning')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {evidence.map((e, i) => (
                      <TableRow key={`${e.signal}-${i}`}>
                        <TableCell className="font-mono text-xs">{e.signal}</TableCell>
                        <TableCell className="break-all text-xs">{e.value}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{e.meaning}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
            {note ? (
              <Alert variant="default" data-testid="http2_checker-note">
                <AlertDescription className="text-xs">{note}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        );
      }}
    />
  );
}
