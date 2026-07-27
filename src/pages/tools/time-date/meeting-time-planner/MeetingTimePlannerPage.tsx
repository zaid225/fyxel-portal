// Meeting Time Planner (time_date.meeting_time_planner).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { timeDateRunner } from '@/lib/runners/time-date-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Slot { utc_hour: number; per_zone: Array<{ zone: string; local_time: string; in_work_hours: boolean }>; overlap_count: number }

export interface MeetingTimePlannerPageProps { category: PublicCategory; tool: PublicTool; }
export default function MeetingTimePlannerPage({ category, tool }: MeetingTimePlannerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [zones, setZones] = useState('America/New_York\nEurope/London\nAsia/Kolkata\nAsia/Tokyo');
  const [date, setDate] = useState('2026-06-02');
  const [workStart, setWorkStart] = useState('9');
  const [workEnd, setWorkEnd] = useState('18');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await timeDateRunner.run({ toolId: 'time_date.meeting_time_planner', toolSlug: slug, inputs: { zones, date, work_start: Number(workStart), work_end: Number(workEnd) } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const slots = state.o?.slots as Slot[] | undefined;
  const zoneList = (state.o?.zones as string[] | undefined) ?? [];
  const bestUtc = (state.o?.best_slots_utc as number[] | undefined) ?? [];
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="mtp-z">{t('meeting_time_planner.zones_label')}</Label>
            <Textarea id="mtp-z" data-testid="mtp-z" rows={4} value={zones} onChange={(e) => setZones(e.target.value)} className="font-mono text-sm" />
            <p className="text-xs text-muted-foreground">{t('meeting_time_planner.zones_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><Label htmlFor="mtp-d">{t('meeting_time_planner.date_label')}</Label>
              <Input id="mtp-d" data-testid="mtp-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="mtp-ws">{t('meeting_time_planner.work_start_label')}</Label>
              <Input id="mtp-ws" data-testid="mtp-ws" type="number" min={0} max={23} value={workStart} onChange={(e) => setWorkStart(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="mtp-we">{t('meeting_time_planner.work_end_label')}</Label>
              <Input id="mtp-we" data-testid="mtp-we" type="number" min={1} max={24} value={workEnd} onChange={(e) => setWorkEnd(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="mtp-run"><Play className="h-4 w-4" />{t('meeting_time_planner.plan_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t(state.ec === 'VALIDATION_FAILED' ? 'shell.error_validation' : 'shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {slots ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('meeting_time_planner.grid_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm">{t('meeting_time_planner.best_summary', { count: state.o?.best_overlap_count as number, total: zoneList.length })}</p>
            <div className="overflow-x-auto rounded-md border" data-testid="mtp-grid">
              <table className="w-full text-xs">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="px-2 py-1 text-left">UTC</th>
                    {zoneList.map((z) => <th key={z} className="px-2 py-1 text-left">{z}</th>)}
                    <th className="px-2 py-1"><Users className="h-3.5 w-3.5" /></th>
                  </tr>
                </thead>
                <tbody>
                  {slots.map((s) => {
                    const isBest = bestUtc.includes(s.utc_hour);
                    return (
                      <tr key={s.utc_hour} className={`border-t ${isBest ? 'bg-emerald-500/10' : ''}`}>
                        <td className="px-2 py-1 font-mono font-semibold">{String(s.utc_hour).padStart(2, '0')}:00</td>
                        {s.per_zone.map((z, i) => (<td key={i} className={`px-2 py-1 font-mono ${z.in_work_hours ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-muted-foreground'}`}>{z.local_time}</td>))}
                        <td className="px-2 py-1 text-center font-mono">{s.overlap_count}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
