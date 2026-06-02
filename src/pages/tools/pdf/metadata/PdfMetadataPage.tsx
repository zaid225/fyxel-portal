// PDF Metadata (pdf.metadata).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { PdfInput } from '@/components/tools/PdfInput';
import { pdfRunner } from '@/lib/runners/pdf-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfMetadataPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfMetadataPage({ category, tool }: PdfMetadataPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    if (!pdf) return;
    setErr(null);
    const r = await pdfRunner.run({ toolId: 'pdf.metadata', toolSlug: slug, inputs: { pdf } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <PdfInput value={pdf} onChange={setPdf} testidPrefix="pm-pdf" label={t('pdf_metadata.pdf_label')} />
          <Button onClick={run} disabled={!pdf} size="lg" className="gap-2" data-testid="pm-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {([
                ['title', t('pdf_metadata.title_field')],
                ['author', t('pdf_metadata.author_field')],
                ['subject', t('pdf_metadata.subject_field')],
                ['keywords', t('pdf_metadata.keywords_field')],
                ['creator', t('pdf_metadata.creator_field')],
                ['producer', t('pdf_metadata.producer_field')],
                ['creation_date', t('pdf_metadata.creation_date_field')],
                ['modification_date', t('pdf_metadata.modification_date_field')],
                ['page_count', t('pdf_metadata.page_count_field')],
                ['file_size_kb', t('pdf_metadata.file_size_field')],
              ] as const).map(([key, label]) => {
                const v = out[key];
                return (
                  <div key={key} className="rounded-md border bg-muted/10 px-3 py-2" data-testid={`pm-${key}`}>
                    <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
                    <dd className="break-words font-mono text-sm">{v === null || v === undefined ? '—' : String(v)}</dd>
                  </div>
                );
              })}
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
