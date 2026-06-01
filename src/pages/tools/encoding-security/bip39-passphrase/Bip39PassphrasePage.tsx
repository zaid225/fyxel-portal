// BIP-39 Passphrase Generator page (TOOL-encoding_security.bip39_passphrase).
//
// Thin UI on the freshly-promoted `encoding_security-runner.bip39Passphrase`
// handler. Lazy-imports `bip39` (~80 KB including the English wordlist).
//
// BIP-39 mnemonics encode a cryptographically secure random seed as 12-24
// human-readable English words — the canonical backup format for Bitcoin
// + Ethereum wallets. Same phrase → same seed → same wallet (deterministic).
//
// Runner contract:
//   - Optional `strength: 128|160|192|224|256` (default 128 → 12 words).
//   - Optional `passphrase: string` (25th-word salt for seed derivation;
//     does NOT change the mnemonic words themselves).
//   - Output: { mnemonic, word_count, entropy_bits, entropy_hex, seed_hex }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Shield } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const STRENGTH_OPTIONS = ['128', '160', '192', '224', '256'] as const;
type StrengthOption = (typeof STRENGTH_OPTIONS)[number];

export interface Bip39PassphrasePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function Bip39PassphrasePage({
  category,
  tool,
}: Bip39PassphrasePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Bip39PassphraseBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  mnemonic: string | null;
  wordCount: number | null;
  entropyBits: number | null;
  entropyHex: string | null;
  seedHex: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  mnemonic: null,
  wordCount: null,
  entropyBits: null,
  entropyHex: null,
  seedHex: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(o: unknown, k: string): string | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'string' ? v : null;
}

function readNumber(o: unknown, k: string): number | null {
  if (!o || typeof o !== 'object') return null;
  const v = (o as Record<string, unknown>)[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function Bip39PassphraseBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [strength, setStrength] = useState<StrengthOption>('128');
  const [passphrase, setPassphrase] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bip39_passphrase',
      toolSlug: toolFullSlug,
      inputs: { strength: Number(strength), passphrase },
    });
    if (result.ok) {
      setState({
        status: 'success',
        mnemonic: readString(result.outputs, 'mnemonic'),
        wordCount: readNumber(result.outputs, 'word_count'),
        entropyBits: readNumber(result.outputs, 'entropy_bits'),
        entropyHex: readString(result.outputs, 'entropy_hex'),
        seedHex: readString(result.outputs, 'seed_hex'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        mnemonic: null,
        wordCount: null,
        entropyBits: null,
        entropyHex: null,
        seedHex: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy(value: string | null) {
    if (value === null) return;
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');
  const showOutput = state.status === 'success' && state.mnemonic !== null;

  return (
    <div className="space-y-6">
      <Alert variant="default" className="border-amber-500/30 bg-amber-500/10">
        <AlertTitle className="text-amber-900 dark:text-amber-100">
          {t('bip39_passphrase.warning_title')}
        </AlertTitle>
        <AlertDescription>
          {t('bip39_passphrase.warning_body')}
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="bip39-strength">
                {t('bip39_passphrase.strength_label')}
              </Label>
              <Select
                value={strength}
                onValueChange={(v) => setStrength(v as StrengthOption)}
              >
                <SelectTrigger id="bip39-strength" data-testid="bip39-strength">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STRENGTH_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`bip39_passphrase.strength_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {t('bip39_passphrase.strength_help')}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bip39-passphrase">
                {t('bip39_passphrase.passphrase_label')}
              </Label>
              <Input
                id="bip39-passphrase"
                data-testid="bip39-passphrase"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={t('bip39_passphrase.passphrase_placeholder')}
                className="font-mono"
              />
              <p className="text-xs text-muted-foreground">
                {t('bip39_passphrase.passphrase_help')}
              </p>
            </div>
          </div>
          <div>
            <Button
              data-testid="bip39-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Shield className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('bip39_passphrase.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="bip39-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {showOutput && state.mnemonic !== null ? (
            <>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('bip39_passphrase.mnemonic_label')}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => handleCopy(state.mnemonic)}
                    data-testid="bip39-copy-mnemonic"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {t('bip39_passphrase.copy_mnemonic_cta')}
                  </Button>
                </div>
                <div
                  data-testid="bip39-mnemonic"
                  className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6"
                >
                  {state.mnemonic.split(/\s+/).map((word, i) => (
                    <div
                      key={`${word}-${i}`}
                      className="flex items-center gap-1.5 rounded-md border bg-card px-2 py-1.5 font-mono text-sm"
                    >
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {i + 1}
                      </span>
                      <span className="font-medium">{word}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                {(
                  [
                    ['entropy', state.entropyHex, 'bip39_passphrase.entropy_label'],
                    ['seed', state.seedHex, 'bip39_passphrase.seed_label'],
                  ] as const
                ).map(([key, value, labelKey]) =>
                  value ? (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2"
                      data-testid={`bip39-row-${key}`}
                    >
                      <span className="text-xs uppercase tracking-wide text-muted-foreground w-20 shrink-0">
                        {t(labelKey)}
                      </span>
                      <code className="flex-1 break-all font-mono text-xs">{value}</code>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5"
                        onClick={() => handleCopy(value)}
                        data-testid={`bip39-copy-${key}`}
                        aria-label={`Copy ${key}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null,
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                {state.wordCount !== null ? (
                  <Badge variant="outline" data-testid="bip39-word-count">
                    {t('bip39_passphrase.word_count_chip', { count: state.wordCount })}
                  </Badge>
                ) : null}
                {state.entropyBits !== null ? (
                  <Badge variant="outline" data-testid="bip39-entropy-bits">
                    {t('bip39_passphrase.entropy_bits_chip', { bits: state.entropyBits })}
                  </Badge>
                ) : null}
                {state.durationMs !== null ? (
                  <span
                    className="text-muted-foreground ml-auto"
                    data-testid="bip39-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="bip39-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
