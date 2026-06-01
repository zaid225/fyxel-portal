// Password Strength Checker page (encoding_security.password_strength_checker).
//
// password input → { score, label, feedback[] }.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { encodingSecurityRunner } from '@/lib/runners/encoding_security-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface PasswordStrengthCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PasswordStrengthCheckerPage({ category, tool }: PasswordStrengthCheckerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  score: number | null;
  label: string | null;
  feedback: readonly string[] | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', score: null, label: null, feedback: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [password, setPassword] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await encodingSecurityRunner.run({
      toolId: 'encoding_security.password_strength_checker',
      toolSlug: toolFullSlug,
      inputs: { password },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const fb = Array.isArray(o.feedback) ? o.feedback.filter((x): x is string => typeof x === 'string') : null;
      setState({
        status: 'success',
        score: typeof o.score === 'number' ? o.score : null,
        label: typeof o.label === 'string' ? o.label : (typeof o.strength === 'string' ? o.strength : null),
        feedback: fb,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const scoreBarPct = state.score !== null ? Math.min(100, Math.max(0, (state.score / 5) * 100)) : 0;
  const barColor = state.score === null ? 'bg-muted' : state.score >= 4 ? 'bg-green-500' : state.score >= 3 ? 'bg-yellow-500' : state.score >= 2 ? 'bg-orange-500' : 'bg-red-500';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="psc-password">{t('password_strength_checker.password_label')}</Label>
            <Input id="psc-password" data-testid="psc-password" type="text" value={password}
              onChange={(e) => setPassword(e.target.value)} className="font-mono"
              autoComplete="off" placeholder={t('password_strength_checker.password_placeholder')} />
            <p className="text-xs text-muted-foreground">{t('password_strength_checker.password_help')}</p>
          </div>
          <div>
            <Button data-testid="psc-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="psc-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.score !== null ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium" data-testid="psc-label">{state.label ?? '—'}</span>
                  <span className="text-sm font-mono tabular-nums" data-testid="psc-score">{state.score} / 5</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div data-testid="psc-bar" className={`h-full transition-all ${barColor}`} style={{ width: `${scoreBarPct}%` }} />
                </div>
              </div>
              {state.feedback && state.feedback.length > 0 ? (
                <ul className="space-y-1 list-disc pl-5 text-sm" data-testid="psc-feedback">
                  {state.feedback.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              ) : null}
              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="psc-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="psc-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
