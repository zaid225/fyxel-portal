// OTP Generator page (encoding_security.otp_generator).
//
// Generates HOTP / TOTP codes. Secret is base32 (Google Authenticator
// format). For HOTP, the page also accepts a counter input.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TYPES = ['totp', 'hotp'] as const;
type OtpType = (typeof TYPES)[number];

export interface OtpGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function OtpGeneratorPage({ category, tool }: OtpGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  type: string | null;
  counter: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', code: null, type: null, counter: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [secret, setSecret] = useState('');
  const [type, setType] = useState<OtpType>('totp');
  const [digits, setDigits] = useState('6');
  const [period, setPeriod] = useState('30');
  const [counter, setCounter] = useState('0');
  const [state, setState] = useState<RunState>(INITIAL);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const inputs: Record<string, unknown> = {
      secret, type, digits: Number(digits), period: Number(period),
    };
    if (type === 'hotp') inputs.counter = Number(counter);
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.otp_generator',
      toolSlug: toolFullSlug,
      inputs,
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        code: typeof o.code === 'string' ? o.code : null,
        type: typeof o.type === 'string' ? o.type : null,
        counter: typeof o.counter === 'number' ? o.counter : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.code) return;
    try { await navigator.clipboard.writeText(state.code); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const stepSec = Math.max(15, Number(period) || 30);
  const secondsLeft = stepSec - Math.floor(now / 1000) % stepSec;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="otp-secret">{t('otp_generator.secret_label')}</Label>
            <Input id="otp-secret" data-testid="otp-secret" type="text" value={secret}
              onChange={(e) => setSecret(e.target.value)} placeholder={t('otp_generator.secret_placeholder')}
              className="font-mono" autoComplete="off" />
            <p className="text-xs text-muted-foreground">{t('otp_generator.secret_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="otp-type">{t('otp_generator.type_label')}</Label>
              <Select value={type} onValueChange={(v) => setType(v as OtpType)}>
                <SelectTrigger id="otp-type" data-testid="otp-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {TYPES.map((tt) => <SelectItem key={tt} value={tt}>{tt.toUpperCase()}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="otp-digits">{t('otp_generator.digits_label')}</Label>
              <Input id="otp-digits" data-testid="otp-digits" type="number" min={6} max={8} step={1} value={digits} onChange={(e) => setDigits(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="otp-period">{t('otp_generator.period_label')}</Label>
              <Input id="otp-period" data-testid="otp-period" type="number" min={15} max={120} step={1} value={period} onChange={(e) => setPeriod(e.target.value)} disabled={type === 'hotp'} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="otp-counter">{t('otp_generator.counter_label')}</Label>
              <Input id="otp-counter" data-testid="otp-counter" type="number" min={0} step={1} value={counter} onChange={(e) => setCounter(e.target.value)} disabled={type === 'totp'} />
            </div>
          </div>
          <div className="flex gap-2">
            <Button data-testid="otp-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
            {type === 'totp' ? (
              <Button data-testid="otp-refresh" variant="outline" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
                <RefreshCw className="h-4 w-4" aria-hidden="true" />{t('otp_generator.refresh_cta')}
              </Button>
            ) : null}
          </div>
          {type === 'totp' && state.status === 'success' ? (
            <p className="text-xs text-muted-foreground" data-testid="otp-window">
              {t('otp_generator.window_chip', { seconds: secondsLeft })}
            </p>
          ) : null}
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="otp-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.code !== null ? (
            <>
              <div data-testid="otp-code" className="rounded-md border bg-muted/30 p-6 text-center font-mono text-4xl tabular-nums tracking-widest">
                {state.code}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="otp-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {state.type ? <span data-testid="otp-type-chip">{state.type.toUpperCase()}</span> : null}
                  {state.counter !== null ? <span data-testid="otp-counter-chip">{t('otp_generator.counter_chip', { n: state.counter })}</span> : null}
                  {state.durationMs !== null ? <span data-testid="otp-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="otp-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
