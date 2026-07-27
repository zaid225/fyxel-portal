// Countdown Timer page (time_date.countdown_timer). UI-only.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

function ymdLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface CountdownTimerPageProps { category: PublicCategory; tool: PublicTool; }
export default function CountdownTimerPage({ category, tool }: CountdownTimerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [target, setTarget] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return ymdLocal(d);
  });
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // A cleared/invalid datetime-local field yields NaN, and NaN propagates
  // through Math.max → the grid rendered literal "NaN" in all four cells.
  // Treat an invalid target as "no countdown" (zeroed → shows the done state).
  const rawTargetMs = new Date(target).getTime();
  const targetMs = Number.isFinite(rawTargetMs) ? rawTargetMs : now;
  const remainMs = Math.max(0, targetMs - now);
  const sec = Math.floor(remainMs / 1000);
  const days = Math.floor(sec / 86400);
  const hours = Math.floor((sec % 86400) / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  const done = remainMs === 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('countdown_timer.target_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="ct-target">{t('countdown_timer.target_label')}</Label>
            <Input id="ct-target" data-testid="ct-target" type="datetime-local" value={target}
              onChange={(e) => setTarget(e.target.value)} className="font-mono" />
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('countdown_timer.remaining_heading')}</CardTitle></CardHeader>
        <CardContent>
          {done ? (
            <div data-testid="ct-done" className="rounded-md border bg-muted/30 p-8 text-center text-2xl font-medium">
              {t('countdown_timer.done_label')}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-3 text-center" data-testid="ct-remaining">
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="font-mono text-4xl tabular-nums" data-testid="ct-days">{days}</div>
                <div className="text-xs text-muted-foreground">{t('countdown_timer.days_label')}</div>
              </div>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="font-mono text-4xl tabular-nums" data-testid="ct-hours">{hours}</div>
                <div className="text-xs text-muted-foreground">{t('countdown_timer.hours_label')}</div>
              </div>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="font-mono text-4xl tabular-nums" data-testid="ct-minutes">{minutes}</div>
                <div className="text-xs text-muted-foreground">{t('countdown_timer.minutes_label')}</div>
              </div>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="font-mono text-4xl tabular-nums" data-testid="ct-seconds">{seconds}</div>
                <div className="text-xs text-muted-foreground">{t('countdown_timer.seconds_label')}</div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
