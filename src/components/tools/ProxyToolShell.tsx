// ProxyToolShell — shared body for tools whose actual work happens on the
// backend (CORS-blocked HTTP fetches, raw TCP, headless rendering). The
// FE renders the input fields + Run button + structured output + clear
// NOT_IMPLEMENTED messaging until the backend route ships.
//
// Used by: seo.http_header_viewer, seo.page_size_checker,
//          seo.redirect_checker, seo.website_analyzer, networking.port_checker

import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { proxyRunner } from '@/lib/runners/proxy-runner';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { recordToolRun } from '@/lib/sharing/share-snapshot';

export interface ProxyToolShellProps {
  toolId: string;
  toolFullSlug: string;
  testidPrefix: string;
  /** Render the input fields. The shell owns the Run button + output card. */
  inputs: ReactNode;
  /** Map the fields into the runner inputs object. */
  buildInputs: () => Record<string, unknown>;
  /** Render outputs once `state.outputs` lands. */
  renderOutputs: (outputs: Record<string, unknown>) => ReactNode;
  /** Disable Run when fields are empty / invalid. */
  canRun: boolean;
}

interface S {
  status: 'idle' | 'running' | 'success' | 'error';
  outputs: Record<string, unknown> | null;
  ec: string | null;
  em: string | null;
  ms: number | null;
}
const I: S = { status: 'idle', outputs: null, ec: null, em: null, ms: null };

export function ProxyToolShell({
  toolId, toolFullSlug, testidPrefix, inputs, buildInputs, renderOutputs, canRun,
}: ProxyToolShellProps) {
  const { t } = useTranslation('tools');
  const [state, setState] = useState<S>(I);

  async function run() {
    setState({ ...I, status: 'running' });
    const built = buildInputs();
    const r = await proxyRunner.run({ toolId, toolSlug: toolFullSlug, inputs: built });
    if (r.ok) {
      const outputs = r.outputs as Record<string, unknown>;
      setState({ status: 'success', outputs, ec: null, em: null, ms: r.durationMs });
      // Capture the run so "Share this tool" mints a non-blank share — parity
      // with DataTransformShell / ValidatorShell / UnitConverterShell, which
      // all record on success. Server-proxied tools were the gap.
      recordToolRun(toolFullSlug, { inputSnapshot: built, outputSnapshot: outputs });
    } else {
      setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
    }
  }

  // Decode the error code into a clear blurb. NOT_IMPLEMENTED gets its own
  // copy (this isn't a user mistake — the backend route just isn't up yet).
  const errorBlurb = state.ec === 'NOT_IMPLEMENTED'
    ? t('shell.error_backend_required', { defaultValue: 'Backend service required' })
    : state.ec === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {inputs}
          <Button onClick={run} disabled={!canRun || state.status === 'running'} size="lg" className="gap-2" data-testid={`${testidPrefix}-run`}>
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant={state.ec === 'NOT_IMPLEMENTED' ? 'default' : 'destructive'} data-testid={`${testidPrefix}-error`}>
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.em ? <AlertDescription className="break-words text-xs">{state.em}</AlertDescription> : null}
          {/* When the plan quota is spent (and credits too), offer Upgrade / Buy
              credits — self-gates on the code, so it's inert for other errors. */}
          <QuotaUpsellActions errorCode={state.ec} />
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.outputs ? renderOutputs(state.outputs)
            : <p className="text-sm text-muted-foreground" data-testid={`${testidPrefix}-placeholder`}>{t('shell.output_placeholder')}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
