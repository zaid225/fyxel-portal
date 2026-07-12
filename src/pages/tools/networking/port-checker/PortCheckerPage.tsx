// Port Checker (networking.port_checker) — server-bound (raw TCP).
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle } from 'lucide-react';
import { z } from 'zod';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { hostSchema, portSchema } from '@/lib/schemas/tool-input';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// No 25/SMTP chip: the backend (networking.ts) always rejects port 25 —
// Cloudflare Workers can't open outbound SMTP connections — so it's a
// guaranteed VALIDATION_FAILED. The field still accepts 25 if typed in
// manually (the backend returns a clear error), we just don't advertise it
// as a one-click "common port".
const COMMON_PORTS = [
  { port: 21, name: 'FTP' }, { port: 22, name: 'SSH' },
  { port: 53, name: 'DNS' }, { port: 80, name: 'HTTP' }, { port: 110, name: 'POP3' },
  { port: 143, name: 'IMAP' }, { port: 443, name: 'HTTPS' }, { port: 3306, name: 'MySQL' },
  { port: 5432, name: 'PostgreSQL' }, { port: 6379, name: 'Redis' }, { port: 27017, name: 'MongoDB' },
];

export interface PortCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PortCheckerPage({ category, tool }: PortCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

// `port` is a coerced number (portSchema outputs `number`), which doesn't fit
// useToolTextForm's `T extends Record<string, string>` constraint — so only
// `host` (string in, string out) goes through the RHF+Zod form; `port` is
// validated separately via a plain `portSchema.safeParse` on local state.
type HostFormValues = { host: string };
const hostFieldSchema = z.object({ host: hostSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid: hostValid, getSubmitValues } = useToolTextForm<HostFormValues>({
    schema: hostFieldSchema,
    defaultValues: { host: '' },
  });
  const [port, setPort] = useState('80');
  const portResult = useMemo(() => portSchema.safeParse(port), [port]);
  const portErrorKey = portResult.success ? undefined : (portResult.error.issues[0]?.message as string | undefined);
  const canRun = hostValid && portResult.success;

  return (
    <ProxyToolShell
      toolId="networking.port_checker"
      toolFullSlug={slug}
      testidPrefix="pc"
      canRun={canRun}
      buildInputs={() => ({ host: getSubmitValues().host, port: portResult.success ? portResult.data : Number(port) })}
      inputs={
        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <div className="space-y-2">
            <Label htmlFor="pc-host" className={cn(errors.host && 'text-destructive')}>{t('port_checker.host_label')}</Label>
            <Input
              id="pc-host"
              data-testid="pc-host"
              value={values.host}
              onChange={(e) => setField('host', e.target.value)}
              placeholder={t('port_checker.host_placeholder')}
              aria-invalid={Boolean(errors.host) || undefined}
            />
            {errors.host ? (
              <p className="text-[0.8rem] font-medium text-destructive" role="alert" data-testid="pc-host-error">
                {t(`shell.validation_${errors.host}`)}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="pc-port" className={cn(portErrorKey && 'text-destructive')}>{t('port_checker.port_label')}</Label>
            <Input
              id="pc-port"
              data-testid="pc-port"
              type="number"
              min={1}
              max={65535}
              value={port}
              onChange={(e) => setPort(e.target.value)}
              aria-invalid={Boolean(portErrorKey) || undefined}
            />
            {portErrorKey ? (
              <p className="text-[0.8rem] font-medium text-destructive" role="alert" data-testid="pc-port-error">
                {t(`shell.validation_${portErrorKey}`)}
              </p>
            ) : null}
          </div>
          <div className="sm:col-span-2 space-y-1">
            <p className="text-xs text-muted-foreground">{t('port_checker.common_label')}</p>
            <div className="flex flex-wrap gap-1">
              {COMMON_PORTS.map((p) => (
                <button key={p.port} type="button" onClick={() => setPort(String(p.port))}
                  className="rounded-md border bg-card px-2 py-0.5 text-xs hover:bg-muted"
                  data-testid={`pc-common-${p.port}`}>
                  {p.port} <span className="text-muted-foreground">{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      }
      renderOutputs={(outputs) => {
        const open = outputs.open as boolean | undefined;
        const checkedHost = outputs.host as string | undefined;
        const checkedPort = outputs.port as number | undefined;
        const latencyMs = outputs.latency_ms as number | null | undefined;
        const error = outputs.error as string | undefined;
        return (
          <div className="flex items-start gap-3">
            {open
              ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
              : <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" aria-hidden="true" />}
            <div className="flex-1 space-y-1.5">
              <Badge variant={open ? 'default' : 'destructive'} data-testid="pc-status-badge">
                {open ? t('port_checker.status_open') : t('port_checker.status_closed')}
              </Badge>
              <p className="text-lg font-semibold" data-testid="pc-result">
                {open
                  ? t('port_checker.result_open', { host: checkedHost, port: checkedPort })
                  : t('port_checker.result_closed', { host: checkedHost, port: checkedPort })}
              </p>
              {latencyMs !== undefined && latencyMs !== null ? (
                <p className="text-sm text-muted-foreground" data-testid="pc-latency">
                  {t('port_checker.latency_label', { ms: Math.round(latencyMs) })}
                </p>
              ) : null}
              {error ? (
                <p className="text-xs text-muted-foreground" data-testid="pc-error-reason">{error}</p>
              ) : null}
            </div>
          </div>
        );
      }}
    />
  );
}
