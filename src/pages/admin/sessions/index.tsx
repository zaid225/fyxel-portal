// /admin/sessions — REC-01 session-replay viewer. Gated to admins in App.tsx. Lists recordings and
// replays the selected one with rrweb-player (dynamic-imported so it code-splits into this route).
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useSessions, useSessionEvents } from '@/hooks/useAdminSessions';

const fmtTime = (iso: string | null) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

/** Mounts rrweb-player into a div for the given events. Player libs load only here (code-split). */
function SessionPlayer({ events, t }: { events: unknown[]; t: ReturnType<typeof useTranslation>['t'] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || events.length < 2) return;
    let destroy: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const mod = await import('rrweb-player');
      await import('rrweb-player/dist/style.css');
      if (cancelled || !ref.current) return;
      ref.current.innerHTML = '';
      const RRWebPlayer = mod.default as unknown as new (o: {
        target: HTMLElement;
        props: { events: unknown[]; autoPlay: boolean; width: number; height: number };
      }) => { $destroy?: () => void };
      const player = new RRWebPlayer({
        target: ref.current,
        props: { events, autoPlay: false, width: ref.current.clientWidth || 900, height: 480 },
      });
      destroy = () => {
        try {
          player.$destroy?.();
        } catch {
          /* ignore */
        }
      };
    })();
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [events]);

  if (events.length < 2) {
    return <p className="text-muted-foreground text-sm">{t('player.short')}</p>;
  }
  return <div ref={ref} className="overflow-hidden rounded border" />;
}

export default function AdminSessionsPage() {
  const { t } = useTranslation('sessions');
  const list = useSessions();
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const detail = useSessionEvents(selected);

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6" data-testid="admin-sessions">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{t('page.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('page.subtitle')}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Session list */}
        <Card>
          <CardHeader>
            <CardTitle>{t('list.title')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {list.isLoading ? (
              <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
            ) : list.error ? (
              <p role="alert" className="text-destructive text-sm">{t('common.error')}</p>
            ) : (list.data?.rows.length ?? 0) === 0 ? (
              <p className="text-muted-foreground rounded border border-dashed p-4 text-center text-sm">{t('empty')}</p>
            ) : (
              list.data!.rows.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelected(s.session_id)}
                  className={`hover:bg-muted flex w-full items-center justify-between gap-2 rounded px-2 py-2 text-left text-sm ${selected === s.session_id ? 'bg-muted' : ''}`}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{fmtTime(s.last_at ?? s.created_at)}</span>
                    <span className="text-muted-foreground block truncate font-mono text-xs">
                      {s.user_id ?? t('anon')}
                    </span>
                  </span>
                  <Badge variant="outline">{s.event_count}</Badge>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {/* Player */}
        <Card>
          <CardHeader>
            <CardDescription>{selected ?? t('player.select')}</CardDescription>
          </CardHeader>
          <CardContent>
            {!selected ? (
              <p className="text-muted-foreground text-sm">{t('player.select')}</p>
            ) : detail.isLoading ? (
              <Skeleton className="h-[480px] w-full" />
            ) : detail.error ? (
              <p role="alert" className="text-destructive text-sm">{t('common.error')}</p>
            ) : (
              <SessionPlayer events={detail.data?.events ?? []} t={t} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
