// HTTP Status Code Reference page (TOOL-code.http_status_reference — phase-5-tool-builds-p1).
//
// Pure reference table on top of the LIVE `code-runner.httpStatusReference`
// handler. Two modes: (a) empty input → full status table (every code with
// category, title, description); (b) input "200" → focused view for that
// single status. SEO-magnet page: "HTTP 404", "HTTP 200", "HTTP 500" are
// all top-50 dev queries.
//
// Runner contract (`src/lib/runners/code-runner.ts:httpStatusReference`):
//   - Optional `code: string`. Empty → returns `{ statuses: [...] }` (full
//     list). Provided → returns `{ code, category, title, description }`
//     for that single status. Unknown code → VALIDATION_FAILED.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeRunner } from '@/lib/runners/code-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface StatusEntry {
  code: string;
  category: string;
  name: string;
  description: string;
}

export interface HttpStatusReferencePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HttpStatusReferencePage({
  category,
  tool,
}: HttpStatusReferencePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HttpStatusReferenceBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

type ViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'all'; statuses: StatusEntry[] }
  | { status: 'one'; entry: StatusEntry }
  | { status: 'error'; errorMessage: string };

function categoryClassname(cat: string): string {
  switch (cat) {
    case '1xx':
      return 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30';
    case '2xx':
      return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case '3xx':
      return 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30';
    case '4xx':
      return 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30';
    case '5xx':
      return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30';
    default:
      return 'bg-muted text-muted-foreground border-border';
  }
}

function asStatusEntries(outputs: unknown): StatusEntry[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const arr = (outputs as Record<string, unknown>).statuses;
  if (!Array.isArray(arr)) return null;
  return arr.filter(
    (e): e is StatusEntry =>
      !!e &&
      typeof e === 'object' &&
      typeof (e as StatusEntry).code === 'string' &&
      typeof (e as StatusEntry).name === 'string',
  );
}

function asSingleEntry(outputs: unknown): StatusEntry | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const o = outputs as Record<string, unknown>;
  if (
    typeof o.code === 'string' &&
    typeof o.category === 'string' &&
    typeof o.name === 'string' &&
    typeof o.description === 'string'
  ) {
    return { code: o.code, category: o.category, name: o.name, description: o.description };
  }
  return null;
}

function HttpStatusReferenceBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<ViewState>({ status: 'idle' });

  // Auto-load the full table on first paint so users land on a useful surface.
  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      setView({ status: 'loading' });
      const result = await codeRunner.run({
        toolId: 'code.http_status_reference',
        toolSlug: toolFullSlug,
        inputs: {},
      });
      if (cancelled) return;
      if (result.ok) {
        const statuses = asStatusEntries(result.outputs);
        if (statuses) setView({ status: 'all', statuses });
        else setView({ status: 'error', errorMessage: 'Unexpected runner shape' });
      } else {
        setView({ status: 'error', errorMessage: result.errorMessage });
      }
    }
    void loadAll();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSearch() {
    const code = search.trim();
    if (!code) {
      // Empty → reload full list
      const result = await codeRunner.run({
        toolId: 'code.http_status_reference',
        toolSlug: toolFullSlug,
        inputs: {},
      });
      if (result.ok) {
        const statuses = asStatusEntries(result.outputs);
        if (statuses) setView({ status: 'all', statuses });
      }
      return;
    }
    setView({ status: 'loading' });
    const result = await codeRunner.run({
      toolId: 'code.http_status_reference',
      toolSlug: toolFullSlug,
      inputs: { code },
    });
    if (result.ok) {
      const entry = asSingleEntry(result.outputs);
      if (entry) setView({ status: 'one', entry });
      else setView({ status: 'error', errorMessage: 'Unexpected runner shape' });
    } else {
      setView({ status: 'error', errorMessage: result.errorMessage });
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('http_status_reference.lookup_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="http-status-code">{t('http_status_reference.code_label')}</Label>
            <div className="flex gap-2">
              <Input
                id="http-status-code"
                data-testid="http-status-code"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                placeholder={t('http_status_reference.code_placeholder')}
                className="font-mono text-base max-w-[12rem]"
              />
              <Button
                data-testid="http-status-search"
                onClick={() => void handleSearch()}
                className="gap-2"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {t('http_status_reference.lookup_cta')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('http_status_reference.code_help')}
            </p>
          </div>
        </CardContent>
      </Card>

      {view.status === 'error' ? (
        <Alert variant="destructive" data-testid="http-status-error">
          <AlertTitle>{t('http_status_reference.not_found_title')}</AlertTitle>
          <AlertDescription className="break-words">{view.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'one' ? (
        <Card data-testid="http-status-detail">
          <CardHeader>
            <div className="flex items-center gap-3 flex-wrap">
              <span
                className="font-mono text-3xl font-semibold tabular-nums"
                data-testid="http-status-detail-code"
              >
                {view.entry.code}
              </span>
              <Badge
                variant="outline"
                className={`text-xs ${categoryClassname(view.entry.category)}`}
                data-testid="http-status-detail-category"
              >
                {view.entry.category}
              </Badge>
              <CardTitle className="text-lg" data-testid="http-status-detail-title">
                {view.entry.name}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-foreground" data-testid="http-status-detail-description">
              {view.entry.description}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('http_status_reference.table_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {view.status === 'loading' ? (
            <p className="text-sm text-muted-foreground" data-testid="http-status-loading">
              {t('shell.running_cta')}
            </p>
          ) : null}
          {view.status === 'all' ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm" data-testid="http-status-table">
                <thead className="bg-muted/30">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('http_status_reference.col_code')}
                    </th>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('http_status_reference.col_category')}
                    </th>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('http_status_reference.col_name')}
                    </th>
                    <th className="text-left px-3 py-2 font-medium hidden md:table-cell">
                      {t('http_status_reference.col_description')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.statuses.map((s) => (
                    <tr
                      key={s.code}
                      className="border-t hover:bg-muted/20"
                      data-testid={`http-status-row-${s.code}`}
                    >
                      <td className="px-3 py-2 font-mono font-medium tabular-nums">
                        {s.code}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          variant="outline"
                          className={`text-xs ${categoryClassname(s.category)}`}
                        >
                          {s.category}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 font-medium">{s.name}</td>
                      <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">
                        {s.description}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
