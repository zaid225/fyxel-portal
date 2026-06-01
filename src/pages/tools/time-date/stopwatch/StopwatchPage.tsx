// Stopwatch page (time_date.stopwatch). UI-only — no runner.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Pause, RotateCcw, Flag } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

function format(ms: number): string {
  const total = Math.floor(ms / 10);
  const cs = total % 100;
  const sec = Math.floor(total / 100) % 60;
  const min = Math.floor(total / 6000) % 60;
  const hr = Math.floor(total / 360000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(hr)}:${pad(min)}:${pad(sec)}.${pad(cs)}`;
}

export interface StopwatchPageProps { category: PublicCategory; tool: PublicTool; }
export default function StopwatchPage({ category, tool }: StopwatchPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef<number | null>(null);
  const baseRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    const tick = () => {
      if (startRef.current !== null) {
        setElapsed(baseRef.current + (performance.now() - startRef.current));
      }
      raf = requestAnimationFrame(tick);
    };
    startRef.current = performance.now();
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); };
  }, [running]);

  function startStop() {
    if (running) {
      baseRef.current = elapsed;
      startRef.current = null;
      setRunning(false);
    } else {
      setRunning(true);
    }
  }
  function reset() {
    setRunning(false);
    setElapsed(0);
    baseRef.current = 0;
    startRef.current = null;
    setLaps([]);
  }
  function lap() {
    setLaps((ls) => [elapsed, ...ls]);
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('stopwatch.heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div data-testid="sw-display" className="rounded-md border bg-muted/30 p-8 text-center font-mono text-5xl tabular-nums">
            {format(elapsed)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button data-testid="sw-toggle" size="lg" onClick={startStop} className="gap-2">
              {running ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {running ? t('stopwatch.pause_cta') : t('stopwatch.start_cta')}
            </Button>
            <Button data-testid="sw-lap" variant="outline" size="lg" onClick={lap} disabled={!running} className="gap-2">
              <Flag className="h-4 w-4" aria-hidden="true" />{t('stopwatch.lap_cta')}
            </Button>
            <Button data-testid="sw-reset" variant="outline" size="lg" onClick={reset} className="gap-2">
              <RotateCcw className="h-4 w-4" aria-hidden="true" />{t('stopwatch.reset_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {laps.length > 0 ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('stopwatch.laps_heading')}</CardTitle></CardHeader>
          <CardContent>
            <ol data-testid="sw-laps" className="space-y-1 text-sm font-mono">
              {laps.map((lapMs, i) => {
                const idx = laps.length - i;
                const prev = laps[i + 1] ?? 0;
                return (
                  <li key={i} className="flex items-center justify-between rounded-md border bg-muted/20 px-3 py-2">
                    <span className="text-muted-foreground">#{idx}</span>
                    <span className="tabular-nums">{format(lapMs - prev)}</span>
                    <span className="tabular-nums text-muted-foreground">{format(lapMs)}</span>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
