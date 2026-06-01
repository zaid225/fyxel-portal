// RSA Keypair Generator page (TOOL-encoding_security.rsa_keypair_generator).
// Runner: { size: 1024|2048|3072|4096 (default 2048) } → { public_key_pem, private_key_pem, size, algorithm }.
// Uses Web Crypto SubtleCrypto.generateKey + exportKey('spki' + 'pkcs8') → PEM-armored output.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SIZES = ['1024', '2048', '3072', '4096'] as const;
type SizeOption = (typeof SIZES)[number];

export interface RsaKeypairGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function RsaKeypairGeneratorPage({ category, tool }: RsaKeypairGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [size, setSize] = useState<SizeOption>('2048');
  const [pubPem, setPubPem] = useState<string | null>(null);
  const [privPem, setPrivPem] = useState<string | null>(null);
  const [actualSize, setActualSize] = useState<number | null>(null);
  const [algorithm, setAlgorithm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true);
    setPubPem(null); setPrivPem(null); setActualSize(null); setAlgorithm(null); setError(null);
    const res = await encodingSecurityRunner.run({
      toolId: 'encoding_security.rsa_keypair_generator',
      toolSlug: toolFullSlug,
      inputs: { size: Number(size) },
    });
    setRunning(false);
    setDurationMs(res.durationMs);
    if (res.ok) {
      const o = res.outputs as Record<string, unknown>;
      setPubPem(typeof o.public_key_pem === 'string' ? o.public_key_pem : null);
      setPrivPem(typeof o.private_key_pem === 'string' ? o.private_key_pem : null);
      setActualSize(typeof o.size === 'number' ? o.size : null);
      setAlgorithm(typeof o.algorithm === 'string' ? o.algorithm : null);
    } else {
      setError(res.errorMessage || t('shell.error_unknown'));
    }
  }

  async function handleCopy(value: string | null) {
    if (value === null) return;
    try { await navigator.clipboard.writeText(value); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  function downloadHref(value: string | null): string {
    if (value === null) return '#';
    return `data:application/x-pem-file;charset=utf-8,${encodeURIComponent(value)}`;
  }

  return (
    <div className="space-y-6">
      <Alert variant="default" className="border-amber-500/30 bg-amber-500/10">
        <AlertTitle className="text-amber-900 dark:text-amber-100">
          {t('rsa_keypair_generator.warning_title')}
        </AlertTitle>
        <AlertDescription>{t('rsa_keypair_generator.warning_body')}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="rsa-size">{t('rsa_keypair_generator.size_label')}</Label>
            <Select value={size} onValueChange={(v) => setSize(v as SizeOption)}>
              <SelectTrigger id="rsa-size" data-testid="rsa-size" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SIZES.map((s) => (
                  <SelectItem key={s} value={s}>{t(`rsa_keypair_generator.size_options.${s}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('rsa_keypair_generator.size_help')}</p>
          </div>
          <div>
            <Button data-testid="rsa-run" size="lg" onClick={handleRun} disabled={running} className="gap-2">
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {running ? t('rsa_keypair_generator.generating_cta') : t('rsa_keypair_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error !== null ? (
        <Alert variant="destructive" data-testid="rsa-error">
          <AlertTitle>{t('shell.error_validation')}</AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {pubPem !== null && privPem !== null ? (
            <>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {actualSize !== null ? (
                  <Badge variant="outline" data-testid="rsa-size-badge">
                    {t('rsa_keypair_generator.size_chip', { bits: actualSize })}
                  </Badge>
                ) : null}
                {algorithm !== null ? (
                  <Badge variant="outline" data-testid="rsa-algo-badge" className="font-mono">
                    {algorithm}
                  </Badge>
                ) : null}
                {durationMs !== null ? (
                  <span className="text-muted-foreground ml-auto" data-testid="rsa-duration">
                    {t('shell.duration_ms', { ms: Math.round(durationMs) })}
                  </span>
                ) : null}
              </div>

              <div className="space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                      {t('rsa_keypair_generator.public_label')}
                    </Label>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => handleCopy(pubPem)} data-testid="rsa-copy-public">
                        <Copy className="h-3.5 w-3.5" />
                        {t('shell.copy_output')}
                      </Button>
                      <Button asChild variant="ghost" size="sm" className="gap-1.5">
                        <a data-testid="rsa-download-public" href={downloadHref(pubPem)} download="public.pem">
                          <Download className="h-3.5 w-3.5" />
                          .pem
                        </a>
                      </Button>
                    </div>
                  </div>
                  <pre
                    data-testid="rsa-public-output"
                    className="max-h-[16rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono whitespace-pre"
                  >
                    {pubPem}
                  </pre>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs uppercase tracking-wide text-rose-600 dark:text-rose-400 font-semibold">
                      {t('rsa_keypair_generator.private_label')}
                    </Label>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => handleCopy(privPem)} data-testid="rsa-copy-private">
                        <Copy className="h-3.5 w-3.5" />
                        {t('shell.copy_output')}
                      </Button>
                      <Button asChild variant="ghost" size="sm" className="gap-1.5">
                        <a data-testid="rsa-download-private" href={downloadHref(privPem)} download="private.pem">
                          <Download className="h-3.5 w-3.5" />
                          .pem
                        </a>
                      </Button>
                    </div>
                  </div>
                  <pre
                    data-testid="rsa-private-output"
                    className="max-h-[16rem] overflow-auto rounded-md border bg-rose-500/5 border-rose-500/30 p-3 text-xs font-mono whitespace-pre"
                  >
                    {privPem}
                  </pre>
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rsa-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
