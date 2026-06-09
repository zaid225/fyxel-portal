// SSL Cert Format Converter (networking.ssl_cert_format_converter).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface SslCertFormatConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function SslCertFormatConverterPage({ category, tool }: SslCertFormatConverterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [input, setInput] = useState('');
  const [to, setTo] = useState('pem');
  const [out, setOut] = useState('');
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await networkingRunner.run({ toolId: 'networking.ssl_cert_format_converter', toolSlug: slug, inputs: { input, to } });
    if (r.ok) setOut(String((r.outputs as Record<string, unknown>).output ?? '')); else { setOut(''); setErr(r.errorMessage); }
  }
  async function copy() { try { await navigator.clipboard.writeText(out); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="scfc-to">{t('ssl_cert_format_converter.to_label')}</Label>
          <Select value={to} onValueChange={setTo}>
            <SelectTrigger id="scfc-to" data-testid="scfc-to"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pem">PEM</SelectItem>
              <SelectItem value="der">DER (base64)</SelectItem>
            </SelectContent>
          </Select>
          <Label htmlFor="scfc-in">{t('ssl_cert_format_converter.input_label')}</Label>
          <Textarea id="scfc-in" data-testid="scfc-in" rows={10} value={input} onChange={(e) => setInput(e.target.value)}
            placeholder="-----BEGIN CERTIFICATE----- ... or bare base64 DER" className="font-mono text-xs" />
          <Button onClick={run} disabled={!input.trim()} size="lg" className="gap-2" data-testid="scfc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-xs" data-testid="scfc-out">{out}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
