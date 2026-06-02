// Pomodoro Timer (student.pomodoro_timer).
//
// Classic 25/5 cycle:
//   - Focus phase: 25 min
//   - Short break: 5 min
//   - Long break: 15 min after every 4 focus sessions
//
// Progress is shown as a circular ring (SVG, no canvas) so it renders
// crisply at any zoom. Phase transitions trigger an unobtrusive beep
// (Web Audio API — no asset download, no third-party). Tab-title shows
// the live countdown so the user can keep the tab in the background.
// All settings are tunable. Pure client-side, zero deps.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Pause, RotateCcw, SkipForward, Settings, Volume2, VolumeX } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type Phase = 'focus' | 'short_break' | 'long_break';

interface Settings {
  focusMin: number;
  shortMin: number;
  longMin: number;
  longEvery: number;
}

const DEFAULT_SETTINGS: Settings = {
  focusMin: 25,
  shortMin: 5,
  longMin: 15,
  longEvery: 4,
};

function clampMin(raw: number, fallback: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return fallback;
  return Math.min(180, Math.round(raw));
}

function phaseDurationSec(phase: Phase, s: Settings): number {
  if (phase === 'focus') return s.focusMin * 60;
  if (phase === 'long_break') return s.longMin * 60;
  return s.shortMin * 60;
}

function format(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// Plays a short two-tone beep via Web Audio API. No asset, no third-party.
function playChime(): void {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [880, 660].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.0001, now + i * 0.2);
      gain.gain.exponentialRampToValueAtTime(0.2, now + i * 0.2 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.2 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.2);
      osc.stop(now + i * 0.2 + 0.2);
    });
    setTimeout(() => ctx.close().catch(() => undefined), 800);
  } catch {
    // Audio is best-effort; user just doesn't get a beep.
  }
}

export interface PomodoroTimerPageProps { category: PublicCategory; tool: PublicTool; }
export default function PomodoroTimerPage({ category, tool }: PomodoroTimerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [phase, setPhase] = useState<Phase>('focus');
  const [remaining, setRemaining] = useState<number>(DEFAULT_SETTINGS.focusMin * 60);
  const [running, setRunning] = useState(false);
  const [focusCount, setFocusCount] = useState(0);
  const [muted, setMuted] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const restoreTitleRef = useRef<string>('');

  // Title update — show live countdown in the browser tab.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (restoreTitleRef.current === '') restoreTitleRef.current = document.title;
    if (running) {
      document.title = `${format(remaining)} · ${phase === 'focus' ? '🍅' : '☕'} Pomodoro`;
    } else {
      document.title = restoreTitleRef.current;
    }
    return () => {
      document.title = restoreTitleRef.current || document.title;
    };
  }, [running, remaining, phase]);

  // Tick loop — single setInterval that decrements remaining seconds.
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemaining((r) => Math.max(0, r - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const advancePhase = useCallback(() => {
    if (!muted) playChime();
    if (phase === 'focus') {
      const nextCount = focusCount + 1;
      setFocusCount(nextCount);
      const nextPhase: Phase = nextCount % settings.longEvery === 0 ? 'long_break' : 'short_break';
      setPhase(nextPhase);
      setRemaining(phaseDurationSec(nextPhase, settings));
    } else {
      setPhase('focus');
      setRemaining(phaseDurationSec('focus', settings));
    }
  }, [phase, focusCount, muted, settings]);

  // Phase transition when remaining hits zero.
  useEffect(() => {
    if (remaining === 0 && running) {
      advancePhase();
    }
  }, [remaining, running, advancePhase]);

  function toggleRunning() {
    setRunning((r) => !r);
  }

  function reset() {
    setRunning(false);
    setPhase('focus');
    setRemaining(settings.focusMin * 60);
    setFocusCount(0);
  }

  function skip() {
    setRunning(false);
    advancePhase();
  }

  function applySettings(patch: Partial<Settings>) {
    const next: Settings = {
      focusMin: clampMin(patch.focusMin ?? settings.focusMin, DEFAULT_SETTINGS.focusMin),
      shortMin: clampMin(patch.shortMin ?? settings.shortMin, DEFAULT_SETTINGS.shortMin),
      longMin: clampMin(patch.longMin ?? settings.longMin, DEFAULT_SETTINGS.longMin),
      longEvery: Math.max(2, Math.min(8, Math.round(patch.longEvery ?? settings.longEvery))),
    };
    setSettings(next);
    if (!running) setRemaining(phaseDurationSec(phase, next));
  }

  const total = phaseDurationSec(phase, settings);
  const progress = useMemo(() => (total > 0 ? 1 - remaining / total : 0), [remaining, total]);
  const radius = 90;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress);

  const phaseLabel = phase === 'focus'
    ? t('pomodoro_timer.phase_focus', { defaultValue: 'Focus' })
    : phase === 'short_break'
      ? t('pomodoro_timer.phase_short', { defaultValue: 'Short break' })
      : t('pomodoro_timer.phase_long', { defaultValue: 'Long break' });

  const ringColor = phase === 'focus'
    ? 'stroke-primary'
    : phase === 'short_break'
      ? 'stroke-blue-500'
      : 'stroke-emerald-500';

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center justify-between gap-2">
            <span>{phaseLabel}</span>
            <Badge variant="outline" data-testid="pomodoro-session-count">
              {t('pomodoro_timer.session_chip', { defaultValue: 'Session {n}', n: focusCount + (phase === 'focus' ? 1 : 0) })}
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-center gap-6 py-8">
          {/* Progress ring */}
          <div className="relative" data-testid="pomodoro-ring" data-phase={phase}>
            <svg width={220} height={220} viewBox="0 0 220 220" aria-hidden="true">
              <circle cx={110} cy={110} r={radius} className="fill-none stroke-muted" strokeWidth={10} />
              <circle
                cx={110}
                cy={110}
                r={radius}
                className={cn('fill-none transition-[stroke-dashoffset] duration-1000 ease-linear', ringColor)}
                strokeWidth={10}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                transform="rotate(-90 110 110)"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span
                className="text-5xl font-bold font-mono tabular-nums"
                data-testid="pomodoro-remaining"
                aria-live="polite"
              >
                {format(remaining)}
              </span>
            </div>
          </div>

          {/* Controls */}
          <div className="flex items-center gap-2">
            <Button
              variant={running ? 'secondary' : 'default'}
              size="lg"
              className="gap-1.5 min-w-32"
              onClick={toggleRunning}
              data-testid="pomodoro-toggle"
              aria-label={running
                ? t('pomodoro_timer.pause_aria', { defaultValue: 'Pause timer' })
                : t('pomodoro_timer.start_aria', { defaultValue: 'Start timer' })}
            >
              {running
                ? (<><Pause className="h-4 w-4" aria-hidden="true" />{t('pomodoro_timer.pause', { defaultValue: 'Pause' })}</>)
                : (<><Play className="h-4 w-4" aria-hidden="true" />{t('pomodoro_timer.start', { defaultValue: 'Start' })}</>)}
            </Button>
            <Button variant="outline" size="lg" className="gap-1.5" onClick={skip} data-testid="pomodoro-skip">
              <SkipForward className="h-4 w-4" aria-hidden="true" />
              {t('pomodoro_timer.skip', { defaultValue: 'Skip' })}
            </Button>
            <Button variant="ghost" size="icon" onClick={reset} data-testid="pomodoro-reset" aria-label={t('pomodoro_timer.reset_aria', { defaultValue: 'Reset' })}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMuted((m) => !m)}
              data-testid="pomodoro-mute"
              aria-pressed={muted}
              aria-label={muted
                ? t('pomodoro_timer.unmute_aria', { defaultValue: 'Unmute chime' })
                : t('pomodoro_timer.mute_aria', { defaultValue: 'Mute chime' })}
            >
              {muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => setShowSettings((s) => !s)} data-testid="pomodoro-settings-toggle" aria-label={t('pomodoro_timer.settings_aria', { defaultValue: 'Settings' })} aria-expanded={showSettings}>
              <Settings className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {showSettings ? (
        <Card data-testid="pomodoro-settings-card">
          <CardHeader>
            <CardTitle className="text-base">{t('pomodoro_timer.settings_heading', { defaultValue: 'Settings' })}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pomo-focus">{t('pomodoro_timer.focus_min', { defaultValue: 'Focus (min)' })}</Label>
              <Input
                id="pomo-focus"
                data-testid="pomodoro-focus-min"
                type="number"
                min={1}
                max={180}
                value={settings.focusMin}
                onChange={(e) => applySettings({ focusMin: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pomo-short">{t('pomodoro_timer.short_min', { defaultValue: 'Short break (min)' })}</Label>
              <Input
                id="pomo-short"
                data-testid="pomodoro-short-min"
                type="number"
                min={1}
                max={60}
                value={settings.shortMin}
                onChange={(e) => applySettings({ shortMin: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pomo-long">{t('pomodoro_timer.long_min', { defaultValue: 'Long break (min)' })}</Label>
              <Input
                id="pomo-long"
                data-testid="pomodoro-long-min"
                type="number"
                min={5}
                max={60}
                value={settings.longMin}
                onChange={(e) => applySettings({ longMin: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pomo-every">{t('pomodoro_timer.long_every', { defaultValue: 'Long break every' })}</Label>
              <Input
                id="pomo-every"
                data-testid="pomodoro-long-every"
                type="number"
                min={2}
                max={8}
                value={settings.longEvery}
                onChange={(e) => applySettings({ longEvery: Number(e.target.value) })}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
