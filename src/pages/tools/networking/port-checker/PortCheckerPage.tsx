// Port Checker (networking.port_checker) — server-bound (raw TCP).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, XCircle } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const COMMON_PORTS = [
  { port: 21, name: 'FTP' }, { port: 22, name: 'SSH' }, { port: 25, name: 'SMTP' },
  { port: 53, name: 'DNS' }, { port: 80, name: 'HTTP' }, { port: 110, name: 'POP3' },
  { port: 143, name: 'IMAP' }, { port: 443, name: 'HTTPS' }, { port: 3306, name: 'MySQL' },
  { port: 5432, name: 'PostgreSQL' }, { port: 6379, name: 'Redis' }, { port: 27017, name: 'MongoDB' },
];

export interface PortCheckerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PortCheckerPage({ category, tool }: PortCheckerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('80');
  const portNum = Number(port);
  const portValid = Number.isFinite(portNum) && portNum > 0 && portNum < 65536;

  return (
    <ProxyToolShell
      toolId="networking.port_checker"
      toolFullSlug={slug}
      testidPrefix="pc"
      canRun={host.trim().length > 0 && portValid}
      buildInputs={() => ({ host: host.trim(), port: portNum })}
      inputs={
        <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
          <div className="space-y-2">
            <Label htmlFor="pc-host">{t('port_checker.host_label')}</Label>
            <Input id="pc-host" data-testid="pc-host" value={host} onChange={(e) => setHost(e.target.value)}
              placeholder={t('port_checker.host_placeholder')} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pc-port">{t('port_checker.port_label')}</Label>
            <Input id="pc-port" data-testid="pc-port" type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} />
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
        const latencyMs = outputs.latency_ms as number | undefined;
        return (
          <div className="flex items-start gap-3">
            {open
              ? <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
              : <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" aria-hidden="true" />}
            <div className="flex-1">
              <p className="text-lg font-semibold" data-testid="pc-result">
                {open
                  ? t('port_checker.result_open', { host: checkedHost, port: checkedPort })
                  : t('port_checker.result_closed', { host: checkedHost, port: checkedPort })}
              </p>
              {latencyMs !== undefined ? (
                <p className="text-sm text-muted-foreground">
                  {t('port_checker.latency_label', { ms: Math.round(latencyMs) })}
                </p>
              ) : null}
            </div>
          </div>
        );
      }}
    />
  );
}
