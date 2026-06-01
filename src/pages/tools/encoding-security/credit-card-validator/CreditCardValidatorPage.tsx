// Credit Card Validator page (TOOL-encoding_security.credit_card_validator).
// Runner: { number } → { valid: boolean, brand?: string, length?: number, reason?: string }.
// Pure Luhn algorithm — no network call.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, CreditCard, XCircle } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CreditCardValidatorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function CreditCardValidatorPage({ category, tool }: CreditCardValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface CardResult {
  valid: boolean;
  brand?: string;
  length?: number;
  reason?: string;
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [number, setNumber] = useState('');
  const [result, setResult] = useState<CardResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  async function handleRun() {
    setRunning(true); setResult(null); setError(null);
    const res = await encodingSecurityRunner.run({
      toolId: 'encoding_security.credit_card_validator',
      toolSlug: toolFullSlug,
      inputs: { number },
    });
    setRunning(false);
    setDurationMs(res.durationMs);
    if (res.ok) {
      const o = res.outputs as Record<string, unknown>;
      setResult({
        valid: o.valid === true,
        brand: typeof o.brand === 'string' ? o.brand : undefined,
        length: typeof o.length === 'number' ? o.length : undefined,
        reason: typeof o.reason === 'string' ? o.reason : undefined,
      });
    } else {
      setError(res.errorMessage || t('shell.error_unknown'));
    }
  }

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>{t('credit_card_validator.privacy_title')}</AlertTitle>
        <AlertDescription>{t('credit_card_validator.privacy_body')}</AlertDescription>
      </Alert>

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cc-number">{t('credit_card_validator.number_label')}</Label>
            <Input
              id="cc-number" data-testid="cc-number"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder={t('credit_card_validator.number_placeholder')}
              inputMode="numeric"
              autoComplete="off"
              className="font-mono text-base"
            />
            <p className="text-xs text-muted-foreground">{t('credit_card_validator.number_help')}</p>
          </div>
          <div>
            <Button data-testid="cc-run" size="lg" onClick={handleRun} disabled={running} className="gap-2">
              <CreditCard className="h-4 w-4" aria-hidden="true" />
              {running ? t('shell.running_cta') : t('credit_card_validator.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {error !== null ? (
        <Alert variant="destructive" data-testid="cc-error">
          <AlertTitle>{t('shell.error_validation')}</AlertTitle>
          <AlertDescription className="break-words font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {result !== null ? (
            <div className="space-y-4">
              <div
                data-testid="cc-verdict"
                data-valid={result.valid}
                className={`flex items-center gap-3 rounded-md border p-4 ${
                  result.valid
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-100'
                    : 'bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-100'
                }`}
              >
                {result.valid ? (
                  <CheckCircle2 className="h-6 w-6 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <p className="font-semibold">
                    {result.valid
                      ? t('credit_card_validator.valid_title')
                      : t('credit_card_validator.invalid_title')}
                  </p>
                  {result.reason ? (
                    <p className="text-sm mt-1" data-testid="cc-reason">
                      {result.reason}
                    </p>
                  ) : (
                    <p className="text-sm mt-1">
                      {result.valid
                        ? t('credit_card_validator.valid_blurb')
                        : t('credit_card_validator.invalid_blurb')}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {result.brand ? (
                  <Badge variant="outline" data-testid="cc-brand">
                    {t('credit_card_validator.brand_chip', { brand: result.brand })}
                  </Badge>
                ) : null}
                {typeof result.length === 'number' ? (
                  <Badge variant="outline" data-testid="cc-length">
                    {t('credit_card_validator.length_chip', { length: result.length })}
                  </Badge>
                ) : null}
                {durationMs !== null ? (
                  <span className="text-muted-foreground ml-auto" data-testid="cc-duration">
                    {t('shell.duration_ms', { ms: Math.round(durationMs) })}
                  </span>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="cc-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
