// WiFi QR Generator page (generators.wifi_qr_generator).
//
// SSID + security + password → WIFI: config string (paste into any QR
// tool to produce a scannable image; image-output is gated behind the
// 'qrcode' library in a follow-up).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SECURITY = ['WPA', 'WEP', 'nopass'] as const;
type Security = (typeof SECURITY)[number];

export interface WifiQrGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function WifiQrGeneratorPage({ category, tool }: WifiQrGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  configString: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', configString: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [ssid, setSsid] = useState('');
  const [security, setSecurity] = useState<Security>('WPA');
  const [password, setPassword] = useState('');
  const [hidden, setHidden] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await generatorsRunner.run({
      toolId: 'generators.wifi_qr_generator',
      toolSlug: toolFullSlug,
      inputs: { ssid, security, password, hidden, format: 'string' },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      const cfg = typeof o.wifi_config_string === 'string' ? o.wifi_config_string : (typeof o.config === 'string' ? o.config : null);
      setState({ status: 'success', configString: cfg, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.configString) return;
    try { await navigator.clipboard.writeText(state.configString); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const isOpen = security === 'nopass';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="wqg-ssid">{t('wifi_qr_generator.ssid_label')}</Label>
            <Input id="wqg-ssid" data-testid="wqg-ssid" type="text" value={ssid}
              onChange={(e) => setSsid(e.target.value)} placeholder={t('wifi_qr_generator.ssid_placeholder')}
              className="font-mono" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="wqg-security">{t('wifi_qr_generator.security_label')}</Label>
              <Select value={security} onValueChange={(v) => setSecurity(v as Security)}>
                <SelectTrigger id="wqg-security" data-testid="wqg-security"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SECURITY.map((s) => <SelectItem key={s} value={s}>{t(`wifi_qr_generator.security_options.${s}`)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="wqg-password">{t('wifi_qr_generator.password_label')}</Label>
              <Input id="wqg-password" data-testid="wqg-password" type="password" value={password}
                onChange={(e) => setPassword(e.target.value)} className="font-mono"
                autoComplete="off" disabled={isOpen} />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="wqg-hidden" data-testid="wqg-hidden" checked={hidden} onCheckedChange={(v) => setHidden(v === true)} />
            <Label htmlFor="wqg-hidden">{t('wifi_qr_generator.hidden_label')}</Label>
          </div>
          <div>
            <Button data-testid="wqg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="wqg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.configString !== null ? (
            <>
              <pre data-testid="wqg-config" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono">{state.configString}</pre>
              <p className="text-xs text-muted-foreground">{t('wifi_qr_generator.help')}</p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="wqg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="wqg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="wqg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
