// Keyword Research (seo.keyword_research) — server-bound proxy (Google
// Suggest + DuckDuckGo autocomplete fan-out).
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { ToolInputFooter } from '@/components/tools/ToolInputFooter';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { makeTextSchema } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type KeywordSource = 'google' | 'duckduckgo' | 'both';
interface KeywordRow { keyword: string; source: KeywordSource }

const SOURCE_VARIANT: Record<KeywordSource, 'default' | 'secondary' | 'outline'> = {
  both: 'default',
  google: 'secondary',
  duckduckgo: 'outline',
};

const SEED_MIN = 2;
const SEED_MAX = 80;

export interface KeywordResearchPageProps { category: PublicCategory; tool: PublicTool; }
export default function KeywordResearchPage({ category, tool }: KeywordResearchPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { seed: string };
// BE `seedInputSchema` (seo.ts) rejects a seed under 2 chars — align the FE
// floor so Run is disabled (rather than a guaranteed VALIDATION_FAILED round-trip).
const keywordResearchSchema = z.object({ seed: makeTextSchema({ min: SEED_MIN, max: SEED_MAX }) });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: keywordResearchSchema,
    defaultValues: { seed: '' },
  });
  return (
    <ProxyToolShell
      toolId="seo.keyword_research"
      toolFullSlug={slug}
      testidPrefix="keyword_research"
      canRun={isValid}
      buildInputs={() => ({ seed: getSubmitValues().seed })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="keyword_research-in">{t('keyword_research.input_label')}</Label>
          <Input
            id="keyword_research-in"
            data-testid="keyword_research-in"
            value={values.seed}
            onChange={(e) => setField('seed', e.target.value)}
            placeholder={t('keyword_research.input_placeholder')}
            aria-invalid={Boolean(errors.seed) || undefined}
          />
          <ToolInputFooter value={values.seed} max={SEED_MAX} min={SEED_MIN} errorKey={errors.seed} testidPrefix="keyword_research" />
          <p className="text-xs text-muted-foreground">{t('keyword_research.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const keywords = (outputs.keywords as KeywordRow[] | undefined) ?? [];
        const count = outputs.count as number | undefined;
        const note = outputs.note as string | undefined;
        return (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground" data-testid="keyword_research-summary">
              {t('keyword_research.result_summary', { n: count ?? keywords.length })}
            </p>
            {keywords.length > 0 ? (
              <div className="overflow-x-auto rounded-md border">
                <Table data-testid="keyword_research-table">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('keyword_research.col_keyword')}</TableHead>
                      <TableHead>{t('keyword_research.col_source')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {keywords.map((row, i) => (
                      <TableRow key={`${row.keyword}-${i}`}>
                        <TableCell className="text-sm">{row.keyword}</TableCell>
                        <TableCell>
                          <Badge variant={SOURCE_VARIANT[row.source]}>{t(`keyword_research.source_${row.source}`)}</Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
            {note ? (
              <Alert variant="default" data-testid="keyword_research-note">
                <AlertDescription className="text-xs">{note}</AlertDescription>
              </Alert>
            ) : null}
          </div>
        );
      }}
    />
  );
}
