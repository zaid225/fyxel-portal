// /admin/activity — LOG-01 activity-log viewer. Gated to admins in App.tsx. Reads
// /api/admin/analytics/activity. Top-events summary (click a chip to filter) + a recent-events table.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, X } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useActivityLog, type ActivityRow } from '@/hooks/useAdminActivity';
import { useDebounce } from '@/hooks/useDebounce';

const fmtTime = (iso: string) => {
  try {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  } catch {
    return iso;
  }
};

/** RFC-4180-safe CSV cell: quote and double any embedded quotes. */
const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Serialize the current rows to CSV + trigger a client-side download (no server round-trip). */
function exportActivityCsv(rows: ActivityRow[]) {
  const header = ['time', 'event', 'user_id', 'tool_slug', 'path'];
  const lines = rows.map((r) =>
    [r.created_at, r.event, r.user_id ?? '', r.tool_slug ?? '', r.path ?? ''].map(csvCell).join(','),
  );
  const csv = [header.join(','), ...lines].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `activity-log-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AdminActivityPage() {
  const { t } = useTranslation('activity');
  const [days, setDays] = useState(7);
  const [event, setEvent] = useState<string | undefined>(undefined);
  const [userInput, setUserInput] = useState('');
  const userFilter = useDebounce(userInput.trim(), 350);
  const q = useActivityLog(days, event, userFilter || undefined);
  const rows = q.data?.rows ?? [];

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6" data-testid="admin-activity">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('page.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('page.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Input
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder={t('filter.userPlaceholder')}
              aria-label={t('filter.userPlaceholder')}
              className="w-full sm:w-56"
            />
            {userInput && (
              <button
                type="button"
                onClick={() => setUserInput('')}
                aria-label={t('filter.clear')}
                className="text-muted-foreground hover:text-foreground absolute right-2 top-1/2 -translate-y-1/2"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v))}>
            <SelectTrigger className="w-32" aria-label={t('range.label')}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="1">{t('range.d1')}</SelectItem>
              <SelectItem value="7">{t('range.d7')}</SelectItem>
              <SelectItem value="30">{t('range.d30')}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportActivityCsv(rows)}
            disabled={rows.length === 0}
          >
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('export.csv')}
          </Button>
        </div>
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
          ) : rows.length === 0 ? (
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
                  {rows.map((r) => (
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
