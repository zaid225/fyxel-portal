// URL Builder page (networking.url_builder).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface UrlBuilderPageProps { category: PublicCategory; tool: PublicTool; }
export default function UrlBuilderPage({ category, tool }: UrlBuilderPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface QPair { key: string; value: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  url: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', url: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [protocol, setProtocol] = useState('https');
  const [host, setHost] = useState('example.com');
  const [port, setPort] = useState('');
  const [path, setPath] = useState('/api/v1');
  const [hash, setHash] = useState('');
  const [pairs, setPairs] = useState<QPair[]>([{ key: 'page', value: '1' }]);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const params: Record<string, string | string[]> = {};
    for (const { key, value } of pairs) {
      if (!key) continue;
      const existing = params[key];
      if (existing === undefined) params[key] = value;
      else if (Array.isArray(existing)) existing.push(value);
      else params[key] = [existing, value];
    }
    const result = await networkingRunner.run({
      toolId: 'networking.url_builder',
      toolSlug: toolFullSlug,
      inputs: { protocol, host, port, path, hash, params },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({ status: 'success', url: typeof o.url === 'string' ? o.url : null, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.url) return;
    try { await navigator.clipboard.writeText(state.url); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  function updatePair(i: number, key: keyof QPair, value: string) {
    setPairs(pairs.map((p, idx) => idx === i ? { ...p, [key]: value } : p));
  }
  function addPair() { setPairs([...pairs, { key: '', value: '' }]); }
  function removePair(i: number) { setPairs(pairs.filter((_, idx) => idx !== i)); }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="ub-protocol">{t('url_builder.protocol_label')}</Label>
              <Input id="ub-protocol" data-testid="ub-protocol" type="text" value={protocol}
                onChange={(e) => setProtocol(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="ub-host">{t('url_builder.host_label')}</Label>
              <Input id="ub-host" data-testid="ub-host" type="text" value={host}
                onChange={(e) => setHost(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ub-port">{t('url_builder.port_label')}</Label>
              <Input id="ub-port" data-testid="ub-port" type="text" value={port}
                onChange={(e) => setPort(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="ub-path">{t('url_builder.path_label')}</Label>
              <Input id="ub-path" data-testid="ub-path" type="text" value={path}
                onChange={(e) => setPath(e.target.value)} className="font-mono" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ub-hash">{t('url_builder.hash_label')}</Label>
              <Input id="ub-hash" data-testid="ub-hash" type="text" value={hash}
                onChange={(e) => setHash(e.target.value)} className="font-mono" />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('url_builder.params_label')}</Label>
            {pairs.map((p, i) => (
              <div key={i} className="flex gap-2" data-testid={`ub-pair-${i}`}>
                <Input type="text" value={p.key} placeholder={t('url_builder.key_placeholder')}
                  onChange={(e) => updatePair(i, 'key', e.target.value)} className="font-mono" data-testid={`ub-pair-${i}-key`} />
                <Input type="text" value={p.value} placeholder={t('url_builder.value_placeholder')}
                  onChange={(e) => updatePair(i, 'value', e.target.value)} className="font-mono" data-testid={`ub-pair-${i}-value`} />
                <Button variant="ghost" size="sm" onClick={() => removePair(i)} aria-label={`remove param ${i}`} className="shrink-0">
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={addPair} className="gap-1" data-testid="ub-add-param">
              <Plus className="h-4 w-4" aria-hidden="true" />{t('url_builder.add_param_cta')}
            </Button>
          </div>
          <div>
            <Button data-testid="ub-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="ub-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.url ? (
            <>
              <pre data-testid="ub-url" className="overflow-x-auto whitespace-pre-wrap break-all rounded-md border bg-muted/30 p-3 text-sm font-mono">{state.url}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="ub-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="ub-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="ub-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
