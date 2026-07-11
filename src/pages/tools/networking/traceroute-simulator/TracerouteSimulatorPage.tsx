// TracerouteSimulator (networking.traceroute_simulator) — server-bound proxy.
// Named SIMULATOR deliberately: the backend synthesizes a labeled hop list
// from DNS + geo-IP data (deterministic, never a real traceroute), so this
// page always renders a PROMINENT "simulated for education" banner — a user
// must never mistake the hop list for a live network measurement.
import { useTranslation } from 'react-i18next';
import { Info } from 'lucide-react';
import { z } from 'zod';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ProxyToolShell } from '@/components/tools/ProxyToolShell';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { hostSchema } from '@/lib/schemas/tool-input';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Hop { hop: number; label: string; ip?: string; latency_ms: number }
interface Destination { country: string; city?: string }

export interface TracerouteSimulatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TracerouteSimulatorPage({ category, tool }: TracerouteSimulatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

type FormValues = { host: string };
const tracerouteSchema = z.object({ host: hostSchema });

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<FormValues>({
    schema: tracerouteSchema,
    defaultValues: { host: '' },
  });
  return (
    <ProxyToolShell
      toolId="networking.traceroute_simulator"
      toolFullSlug={slug}
      testidPrefix="traceroute_simulator"
      canRun={isValid}
      buildInputs={() => ({ host: getSubmitValues().host })}
      inputs={
        <div className="space-y-2">
          <Label htmlFor="traceroute_simulator-in" className={cn(errors.host && 'text-destructive')}>
            {t('traceroute_simulator.input_label')}
          </Label>
          <Input
            id="traceroute_simulator-in"
            data-testid="traceroute_simulator-in"
            value={values.host}
            onChange={(e) => setField('host', e.target.value)}
            placeholder={t('traceroute_simulator.input_placeholder')}
            aria-invalid={Boolean(errors.host) || undefined}
          />
          {errors.host ? (
            <p className="text-[0.8rem] font-medium text-destructive" role="alert" data-testid="traceroute_simulator-in-error">
              {t(`shell.validation_${errors.host}`)}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{t('traceroute_simulator.input_help')}</p>
        </div>
      }
      renderOutputs={(outputs) => {
        const hops = (outputs.hops as Hop[] | undefined) ?? [];
        const destination = outputs.destination as Destination | undefined;
        const ip = outputs.ip as string | undefined;
        const note = outputs.note as string | undefined;
        return (
          <div className="space-y-4">
            <Alert
              variant="default"
              className="border-amber-500/50 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200"
              data-testid="traceroute_simulator-note"
            >
              <Info className="h-4 w-4" aria-hidden="true" />
              <AlertTitle>{t('traceroute_simulator.simulated_title')}</AlertTitle>
              <AlertDescription className="text-xs">{note ?? t('traceroute_simulator.simulated_body')}</AlertDescription>
            </Alert>
            {ip ? (
              <p className="text-sm text-muted-foreground" data-testid="traceroute_simulator-ip">
                {t('traceroute_simulator.resolved_ip_label', { ip })}
              </p>
            ) : null}
            {hops.length > 0 ? (
              <div className="overflow-x-auto rounded-md border">
                <Table data-testid="traceroute_simulator-hops">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('traceroute_simulator.col_hop')}</TableHead>
                      <TableHead>{t('traceroute_simulator.col_label')}</TableHead>
                      <TableHead>{t('traceroute_simulator.col_ip')}</TableHead>
                      <TableHead>{t('traceroute_simulator.col_latency')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {hops.map((h) => (
                      <TableRow key={h.hop}>
                        <TableCell className="font-mono text-xs">{h.hop}</TableCell>
                        <TableCell className="text-xs">{h.label}</TableCell>
                        <TableCell className="font-mono text-xs">{h.ip ?? '—'}</TableCell>
                        <TableCell className="text-xs tabular-nums">
                          {t('traceroute_simulator.latency_ms', { ms: Math.round(h.latency_ms) })}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}
            {destination ? (
              <p className="text-sm text-muted-foreground" data-testid="traceroute_simulator-destination">
                {destination.city
                  ? t('traceroute_simulator.destination_city', { city: destination.city, country: destination.country })
                  : t('traceroute_simulator.destination_country', { country: destination.country })}
              </p>
            ) : null}
          </div>
        );
      }}
    />
  );
}
