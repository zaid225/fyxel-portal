// World Time Clock page (time_date.world_time_clock). UI-only.
//
// Renders current time for a configurable list of IANA timezones via
// Intl.DateTimeFormat. Updates every second.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT_TZS = ['UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo', 'Asia/Kolkata'];

function formatTime(d: Date, tz: string): { time: string; date: string } | null {
  try {
    const time = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d);
    const date = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', year: 'numeric', month: 'short', day: '2-digit' }).format(d);
    return { time, date };
  } catch { return null; }
}

export interface WorldTimeClockPageProps { category: PublicCategory; tool: PublicTool; }
export default function WorldTimeClockPage({ category, tool }: WorldTimeClockPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [tzs, setTzs] = useState<string[]>(DEFAULT_TZS);
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  function addTz() {
    const v = draft.trim();
    if (!v) return;
    if (!tzs.includes(v)) setTzs([...tzs, v]);
    setDraft('');
  }
  function removeTz(tz: string) {
    setTzs(tzs.filter((t) => t !== tz));
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('world_time_clock.heading')}</CardTitle></CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="wtc-clocks">
            {tzs.map((tz) => {
              const f = formatTime(now, tz);
              return (
                <div key={tz} className="rounded-md border bg-muted/30 p-4 relative">
                  <Button variant="ghost" size="sm" onClick={() => removeTz(tz)} aria-label={`remove ${tz}`}
                    className="absolute right-1 top-1 h-6 w-6 p-0" data-testid={`wtc-remove-${tz}`}>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </Button>
                  <div className="text-xs text-muted-foreground font-mono pr-6">{tz}</div>
                  {f ? (
                    <>
                      <div className="mt-1 font-mono text-3xl tabular-nums" data-testid={`wtc-time-${tz}`}>{f.time}</div>
                      <div className="text-xs text-muted-foreground">{f.date}</div>
                    </>
                  ) : (
                    <div className="mt-1 text-sm text-destructive">{t('world_time_clock.invalid_tz')}</div>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('world_time_clock.add_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="wtc-add">{t('world_time_clock.add_label')}</Label>
            <div className="flex gap-2">
              <Input id="wtc-add" data-testid="wtc-add" type="text" value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') addTz(); }}
                placeholder="Asia/Singapore" className="font-mono" />
              <Button data-testid="wtc-add-btn" onClick={addTz} className="gap-1">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">{t('world_time_clock.help')}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
