// PdfUrlToPdf (pdf.url_to_pdf) — server-bound proxy.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PdfUrlToPdfPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfUrlToPdfPage({ category, tool }: PdfUrlToPdfPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [v, setV] = useState('');
  return (
    <ProxyToolShell toolId="pdf.url_to_pdf" toolFullSlug={slug} testidPrefix="url_to_pdf"
      canRun={v.trim().length > 0} buildInputs={() => ({ url: v.trim() })}
      inputs={<div className="space-y-2">
        <Label htmlFor="url_to_pdf-in">{t('url_to_pdf.input_label')}</Label>
        <Input id="url_to_pdf-in" data-testid="url_to_pdf-in" type="url" value={v} onChange={(e) => setV(e.target.value)} placeholder={t('url_to_pdf.input_placeholder')} />
        <p className="text-xs text-muted-foreground">{t('url_to_pdf.input_help')}</p>
      </div>}
      renderOutputs={(outputs) => (
        <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="url_to_pdf-out">{JSON.stringify(outputs, null, 2)}</pre>
      )}
    />
  );
}
