// PDF Signature Check (encoding_security.pdf_signature_check).
import { useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export interface PdfSignatureCheckPageProps { category: PublicCategory; tool: PublicTool; }
export default function PdfSignatureCheckPage({ category, tool }: PdfSignatureCheckPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pdf, setPdf] = useState('');
  const [fileName, setFileName] = useState('');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; if (!f) return;
    setPdf(await fileToDataUrl(f)); setFileName(f.name); setOut(null); setErr(null);
  }
  async function run() {
    setErr(null);
    const r = await encodingSecurityRunner.run({ toolId: 'encoding_security.pdf_signature_check', toolSlug: slug, inputs: { pdf } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const valid = out?.valid as boolean | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="psc-file">{t('pdf_signature_check.file_label')}</Label>
          <div className="flex items-center gap-3">
            <Input id="psc-file" data-testid="psc-file" type="file" accept=".pdf,application/pdf" onChange={onFile} />
            {fileName ? <span className="text-sm text-muted-foreground">{fileName}</span> : null}
          </div>
          <p className="text-xs text-muted-foreground">{t('pdf_signature_check.help')}</p>
          <Button onClick={run} disabled={!pdf} size="lg" className="gap-2" data-testid="psc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className={`rounded-md border p-3 flex items-center gap-2 ${valid ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-destructive/40 bg-destructive/10'}`} data-testid="psc-verdict">
              {valid ? <Check className="h-5 w-5 text-emerald-700" /> : <X className="h-5 w-5 text-destructive" />}
              <span className="text-sm">{String(out.summary)}</span>
            </div>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm">
              <Row label="Magic header" value={out.has_magic_bytes ? '✓' : '✗'} />
              <Row label="EOF marker" value={out.has_eof_marker ? '✓' : '✗'} />
              <Row label="Binary marker" value={out.has_binary_marker ? '✓' : '✗'} />
              <Row label="PDF version" value={String(out.version ?? '—')} />
              <Row label="File size" value={`${Math.round(Number(out.file_size_bytes) / 1024)} KB`} />
              <Row label="Encrypted?" value={out.is_encrypted_hint ? 'Yes' : 'No'} />
              <Row label="Header preview" value={String(out.header_preview ?? '')} mono />
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border bg-muted/10 px-3 py-2">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`text-sm ${mono ? 'font-mono break-all' : ''}`}>{value}</dd>
    </div>
  );
}
