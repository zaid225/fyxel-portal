// Hash Generator page (TOOL-encoding_security.hash_generator).
// Runner: { text, algorithm: SHA-1|SHA-256|SHA-384|SHA-512 (default SHA-256) } → { hash, algorithm }.
// Uses Web Crypto SubtleCrypto.digest — no library needed.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Hash } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const ALGOS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;
type AlgoOption = (typeof ALGOS)[number];

export interface HashGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HashGeneratorPage({ category, tool }: HashGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [algo, setAlgo] = useState<AlgoOption>('SHA-256');
  const [hash, setHash] = useState<string | null>(null);
  const [algoOut, setAlgoOut] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true); setHash(null); setAlgoOut(null); setError(null);
    const res = await encodingSecurityRunner.run({
      toolId: 'encoding_security.hash_generator',
      toolSlug: toolFullSlug,
      inputs: { text, algorithm: algo },
    });
    setRunning(false);
    setDurationMs(res.durationMs);
    if (res.ok) {
      const o = res.outputs as Record<string, unknown>;
      setHash(typeof o.hash === 'string' ? o.hash : null);
      setAlgoOut(typeof o.algorithm === 'string' ? o.algorithm : null);
    } else {
      setError(res.errorMessage || t('shell.error_unknown'));
    }
  }

  async function handleCopy() {
    if (hash === null) return;
    try { await navigator.clipboard.writeText(hash); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hash-gen-text">{t('hash_generator.text_label')}</Label>
            <Textarea
              id="hash-gen-text" data-testid="hash-gen-text" rows={6} value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('hash_generator.text_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('hash_generator.text_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="hash-gen-algo">{t('hash_generator.algo_label')}</Label>
            <Select value={algo} onValueChange={(v) => setAlgo(v as AlgoOption)}>
              <SelectTrigger id="hash-gen-algo" data-testid="hash-gen-algo" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ALGOS.map((a) => (<SelectItem key={a} value={a}>{a}</SelectItem>))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('hash_generator.algo_help')}</p>
          </div>
          <div>
            <Button data-testid="hash-gen-run" size="lg" onClick={handleRun} disabled={running} className="gap-2">
              <Hash className="h-4 w-4" aria-hidden="true" />
              {running ? t('shell.running_cta') : t('hash_generator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error !== null ? (
        <Alert variant="destructive" data-testid="hash-gen-error">
          <AlertTitle>{t('shell.error_validation')}</AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {hash !== null ? (
            <>
              <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2">
                <span className="text-xs uppercase tracking-wide text-muted-foreground w-24 shrink-0">
                  {algoOut ?? algo}
                </span>
                <code data-testid="hash-gen-output" className="flex-1 break-all font-mono text-sm">{hash}</code>
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopy} data-testid="hash-gen-copy" aria-label="Copy hash">
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between gap-3">
                <Badge variant="outline" data-testid="hash-gen-length">
                  {t('hash_generator.length_chip', { length: hash.length })}
                </Badge>
                {durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="hash-gen-duration">
                    {t('shell.duration_ms', { ms: Math.round(durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="hash-gen-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
