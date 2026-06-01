// Base58 Encode/Decode page (TOOL-encoding_security.base58_encode).
// Runner: { text, mode: 'encode'|'decode' (default 'encode') } → { text, encoding?, note? }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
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

const MODES = ['encode', 'decode'] as const;
type ModeOption = (typeof MODES)[number];

export interface Base58EncodePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Base58EncodePage({ category, tool }: Base58EncodePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [mode, setMode] = useState<ModeOption>('encode');
  const [output, setOutput] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true); setOutput(null); setNote(null); setError(null);
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.base58_encode',
      toolSlug: toolFullSlug,
      inputs: { text, mode },
    });
    setRunning(false);
    setDurationMs(result.durationMs);
    if (result.ok) {
      const out = (result.outputs as Record<string, unknown>).text;
      const n = (result.outputs as Record<string, unknown>).note;
      setOutput(typeof out === 'string' ? out : null);
      setNote(typeof n === 'string' ? n : null);
    } else {
      setError(result.errorMessage || t('shell.error_unknown'));
    }
  }

  async function handleCopy() {
    if (output === null) return;
    try { await navigator.clipboard.writeText(output); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="base58-text">{t('base58_encode.text_label')}</Label>
            <Textarea
              id="base58-text" data-testid="base58-text" rows={8} value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('base58_encode.text_placeholder')}
              spellCheck={false} className="resize-y font-mono text-sm"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="base58-mode">{t('base58_encode.mode_label')}</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as ModeOption)}>
              <SelectTrigger id="base58-mode" data-testid="base58-mode" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MODES.map((m) => (
                  <SelectItem key={m} value={m}>{t(`base58_encode.mode_options.${m}`)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Button data-testid="base58-run" size="lg" onClick={handleRun} disabled={running} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />
              {running ? t('shell.running_cta') : t('base58_encode.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error !== null ? (
        <Alert variant="destructive" data-testid="base58-error">
          <AlertTitle>{t('shell.error_validation')}</AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {output !== null ? (
            <>
              <pre data-testid="base58-output" className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono">
                {output}
              </pre>
              {note !== null ? (
                <Alert data-testid="base58-note">
                  <AlertDescription>{note}</AlertDescription>
                </Alert>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <Button data-testid="base58-copy" variant="outline" size="sm" className="gap-2" onClick={handleCopy}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" data-testid="base58-mode-badge">{mode}</Badge>
                  {durationMs !== null ? (
                    <span className="text-xs text-muted-foreground" data-testid="base58-duration">
                      {t('shell.duration_ms', { ms: Math.round(durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="base58-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
