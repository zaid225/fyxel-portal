// /admin/activity — LOG-01 activity-log viewer. Gated to admins in App.tsx. Reads
// /api/admin/analytics/activity. Top-events summary (click a chip to filter) + a recent-events table.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useActivityLog } from '@/hooks/useAdminActivity';

const fmtTime = (iso: string) => {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export default function AdminActivityPage() {
  const { t } = useTranslation('activity');
  const [days, setDays] = useState(7);
  const [event, setEvent] = useState<string | undefined>(undefined);
  const q = useActivityLog(days, event);

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6" data-testid="admin-activity">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('page.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('page.subtitle')}</p>
        </div>
        <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
          <SelectTrigger className="w-32" aria-label={t('range.label')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="1">{t('range.d1')}</SelectItem>
            <SelectItem value="7">{t('range.d7')}</SelectItem>
            <SelectItem value="30">{t('range.d30')}</SelectItem>
          </SelectContent>
        </Select>
      </header>

      {/* Top events summary — click to filter */}
      <Card>
        <CardHeader>
          <CardTitle>{t('summary.title')}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button variant={event ? 'outline' : 'secondary'} size="sm" onClick={() => setEvent(undefined)}>
            {t('filter.all')}
          </Button>
          {q.isLoading ? (
            <Skeleton className="h-8 w-64" />
          ) : (
            (q.data?.by_event ?? []).map((e) => (
              <Button key={e.event} size="sm" variant={event === e.event ? 'secondary' : 'outline'}
                onClick={() => setEvent(e.event)}>
                {e.event}
                <Badge variant="outline" className="ml-2">{e.count}</Badge>
              </Button>
            ))
          )}
        </CardContent>
      </Card>

      {/* Recent events */}
      <Card>
        <CardHeader>
          <CardDescription>{event ?? t('filter.all')}</CardDescription>
        </CardHeader>
        <CardContent>
          {q.isLoading ? (
            <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
          ) : q.error ? (
            <p role="alert" className="text-destructive text-sm">{t('common.error')}</p>
          ) : (q.data?.rows.length ?? 0) === 0 ? (
            <p className="text-muted-foreground rounded border border-dashed p-6 text-center text-sm">{t('empty')}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('col.time')}</TableHead>
                    <TableHead>{t('col.event')}</TableHead>
                    <TableHead>{t('col.user')}</TableHead>
                    <TableHead>{t('col.detail')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {q.data!.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="text-muted-foreground whitespace-nowrap text-xs">{fmtTime(r.created_at)}</TableCell>
                      <TableCell><Badge variant="outline">{r.event}</Badge></TableCell>
                      <TableCell className="max-w-[12rem] truncate font-mono text-xs">
                        {r.user_id ?? <span className="text-muted-foreground italic">{t('anon')}</span>}
                      </TableCell>
                      <TableCell className="text-muted-foreground max-w-[20rem] truncate text-xs">
                        {r.tool_slug ?? r.path ?? '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
