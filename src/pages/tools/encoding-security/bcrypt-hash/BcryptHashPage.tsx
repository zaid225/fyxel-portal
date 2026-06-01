// Bcrypt Hash page (TOOL-encoding_security.bcrypt_hash — phase-5-tool-builds-p1).
//
// Thin UI on the freshly-promoted `encoding_security-runner.bcryptHash`
// handler. Lazy-imports `bcryptjs` (~80 KB) inside the handler.
//
// Runner contract (`src/lib/runners/encoding_security-runner.ts:bcryptHash`):
//   - Required `password: string`. Missing → VALIDATION_FAILED.
//   - Optional `cost: number` (4..15, default 10). Higher cost = exponentially slower.
//   - Output: `{ hash, salt, cost, rounds, byte_size }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface BcryptHashPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function BcryptHashPage({ category, tool }: BcryptHashPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <BcryptHashBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  hash: string | null;
  salt: string | null;
  cost: number | null;
  rounds: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  hash: null,
  salt: null,
  cost: null,
  rounds: null,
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

function BcryptHashBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [password, setPassword] = useState('');
  const [cost, setCost] = useState(10);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.bcrypt_hash',
      toolSlug: toolFullSlug,
      inputs: { password, cost },
    });
    if (result.ok) {
      setState({
        status: 'success',
        hash: readString(result.outputs, 'hash'),
        salt: readString(result.outputs, 'salt'),
        cost: readNumber(result.outputs, 'cost'),
        rounds: readNumber(result.outputs, 'rounds'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        hash: null,
        salt: null,
        cost: null,
        rounds: null,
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
  const showOutput = state.status === 'success' && state.hash !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="bcrypt-password">
              {t('bcrypt_hash.password_label')}
            </Label>
            <Input
              id="bcrypt-password"
              data-testid="bcrypt-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('bcrypt_hash.password_placeholder')}
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              {t('bcrypt_hash.password_help')}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="bcrypt-cost">{t('bcrypt_hash.cost_label')}</Label>
            <Input
              id="bcrypt-cost"
              data-testid="bcrypt-cost"
              type="number"
              min={4}
              max={15}
              value={cost}
              onChange={(e) => setCost(Number(e.target.value) || 10)}
              className="font-mono max-w-[10rem]"
            />
            <p className="text-xs text-muted-foreground">
              {t('bcrypt_hash.cost_help')}
            </p>
          </div>
          <div>
            <Button
              data-testid="bcrypt-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('bcrypt_hash.hashing_cta') : t('bcrypt_hash.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="bcrypt-error">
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
        <CardContent className="space-y-3">
          {showOutput && state.hash !== null ? (
            <>
              <div className="space-y-2">
                {(
                  [
                    ['hash', state.hash, 'bcrypt_hash.hash_label'],
                    ['salt', state.salt, 'bcrypt_hash.salt_label'],
                  ] as const
                ).map(([key, value, labelKey]) =>
                  value ? (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2"
                      data-testid={`bcrypt-row-${key}`}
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
                        data-testid={`bcrypt-copy-${key}`}
                        aria-label={`Copy ${key}`}
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : null,
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {state.cost !== null ? (
                  <Badge variant="outline" data-testid="bcrypt-cost-badge">
                    {t('bcrypt_hash.cost_chip', { cost: state.cost })}
                  </Badge>
                ) : null}
                {state.rounds !== null ? (
                  <Badge variant="outline" data-testid="bcrypt-rounds-badge">
                    {t('bcrypt_hash.rounds_chip', { rounds: state.rounds })}
                  </Badge>
                ) : null}
                {state.durationMs !== null ? (
                  <span
                    className="text-muted-foreground ml-auto"
                    data-testid="bcrypt-duration"
                  >
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="bcrypt-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
