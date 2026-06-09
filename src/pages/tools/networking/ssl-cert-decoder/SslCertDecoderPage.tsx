// SSL Cert Decoder (networking.ssl_cert_decoder) — paste PEM, parse client-side.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SslCertDecoderPageProps { category: PublicCategory; tool: PublicTool; }
export default function SslCertDecoderPage({ category, tool }: SslCertDecoderPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [pem, setPem] = useState('');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await networkingRunner.run({ toolId: 'networking.ssl_cert_decoder', toolSlug: slug, inputs: { pem } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const sans = (out?.subject_alt_names as string[] | undefined) ?? [];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="scd-pem">{t('ssl_cert_decoder.pem_label')}</Label>
          <Textarea id="scd-pem" data-testid="scd-pem" rows={12} value={pem} onChange={(e) => setPem(e.target.value)}
            placeholder="-----BEGIN CERTIFICATE-----&#10;MIID...&#10;-----END CERTIFICATE-----" className="font-mono text-xs" />
          <p className="text-xs text-muted-foreground">{t('ssl_cert_decoder.pem_help')}</p>
          <Button onClick={run} disabled={!pem.trim()} size="lg" className="gap-2" data-testid="scd-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {out.is_valid ? <Badge className="bg-emerald-500/20 text-emerald-700"><Check className="mr-1 h-3 w-3" />Valid</Badge>
                : <Badge variant="destructive"><X className="mr-1 h-3 w-3" />{out.is_expired ? 'Expired' : 'Not yet valid'}</Badge>}
              {out.self_signed ? <Badge variant="outline">Self-signed</Badge> : null}
              <Badge variant="outline">v{String(out.version)}</Badge>
            </div>
            <dl className="space-y-2 text-sm">
              <Row label={t('ssl_cert_decoder.subject_field')} value={String(out.subject)} testid="scd-subject" mono />
              <Row label={t('ssl_cert_decoder.issuer_field')} value={String(out.issuer)} testid="scd-issuer" mono />
              <Row label={t('ssl_cert_decoder.serial_field')} value={String(out.serial_number)} testid="scd-serial" mono />
              <Row label={t('ssl_cert_decoder.valid_from_field')} value={String(out.not_before).slice(0, 10)} testid="scd-nb" />
              <Row label={t('ssl_cert_decoder.valid_until_field')} value={`${String(out.not_after).slice(0, 10)} (${out.days_to_expiry} days)`} testid="scd-na" />
              <Row label={t('ssl_cert_decoder.signature_field')} value={String(out.signature_algorithm)} testid="scd-sig" mono />
              <Row label={t('ssl_cert_decoder.pub_key_field')} value={String(out.public_key_algorithm)} testid="scd-pk" mono />
              <Row label={t('ssl_cert_decoder.fingerprint_field')} value={String(out.fingerprint_sha256)} testid="scd-fp" mono />
            </dl>
            {sans.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{t('ssl_cert_decoder.sans_heading', { n: out.san_count })}</p>
                <ul className="rounded-md border bg-muted/10 p-3 text-xs font-mono space-y-0.5" data-testid="scd-sans">
                  {sans.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            ) : null}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
function Row({ label, value, testid, mono }: { label: string; value: string; testid: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-2 border-b pb-1.5 last:border-0">
      <dt className="text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={mono ? 'font-mono text-xs break-all' : 'text-sm'} data-testid={testid}>{value}</dd>
    </div>
  );
}
