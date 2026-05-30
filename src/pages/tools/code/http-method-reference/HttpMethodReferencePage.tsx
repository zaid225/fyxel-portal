// HTTP Method Reference page (TOOL-code.http_method_reference — phase-5-tool-builds-p1).
//
// Pure reference table on top of the LIVE `code-runner.httpMethodReference`
// handler. Two modes: (a) empty input → full method table with
// safe/idempotent/cacheable booleans; (b) input "POST" → focused detail
// view. SEO-magnet page: "POST vs PUT", "PATCH vs POST" are top dev queries.
//
// Runner contract (`src/lib/runners/code-runner.ts:httpMethodReference`):
//   - Optional `method: string` (auto-uppercased). Empty → returns
//     `{ methods: [...] }`. Provided → returns
//     `{ method, safe, idempotent, cacheable, description }`. Unknown
//     method → VALIDATION_FAILED.

import { useEffect, useState, type ReactElement } from 'react';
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

interface MethodEntry {
  method: string;
  safe: boolean;
  idempotent: boolean;
  cacheable: boolean;
  description: string;
}

export interface HttpMethodReferencePageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function HttpMethodReferencePage({
  category,
  tool,
}: HttpMethodReferencePageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <HttpMethodReferenceBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

type ViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'all'; methods: MethodEntry[] }
  | { status: 'one'; entry: MethodEntry }
  | { status: 'error'; errorMessage: string };

function asMethodEntries(outputs: unknown): MethodEntry[] | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const arr = (outputs as Record<string, unknown>).methods;
  if (!Array.isArray(arr)) return null;
  return arr.filter(
    (e): e is MethodEntry =>
      !!e && typeof e === 'object' && typeof (e as MethodEntry).method === 'string',
  );
}

function asSingleMethod(outputs: unknown): MethodEntry | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const o = outputs as Record<string, unknown>;
  if (
    typeof o.method === 'string' &&
    typeof o.safe === 'boolean' &&
    typeof o.idempotent === 'boolean' &&
    typeof o.cacheable === 'boolean' &&
    typeof o.description === 'string'
  ) {
    return {
      method: o.method,
      safe: o.safe,
      idempotent: o.idempotent,
      cacheable: o.cacheable,
      description: o.description,
    };
  }
  return null;
}

function HttpMethodReferenceBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<ViewState>({ status: 'idle' });

  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      setView({ status: 'loading' });
      const result = await codeRunner.run({
        toolId: 'code.http_method_reference',
        toolSlug: toolFullSlug,
        inputs: {},
      });
      if (cancelled) return;
      if (result.ok) {
        const methods = asMethodEntries(result.outputs);
        if (methods) setView({ status: 'all', methods });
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
    const method = search.trim();
    if (!method) {
      const result = await codeRunner.run({
        toolId: 'code.http_method_reference',
        toolSlug: toolFullSlug,
        inputs: {},
      });
      if (result.ok) {
        const methods = asMethodEntries(result.outputs);
        if (methods) setView({ status: 'all', methods });
      }
      return;
    }
    setView({ status: 'loading' });
    const result = await codeRunner.run({
      toolId: 'code.http_method_reference',
      toolSlug: toolFullSlug,
      inputs: { method },
    });
    if (result.ok) {
      const entry = asSingleMethod(result.outputs);
      if (entry) setView({ status: 'one', entry });
      else setView({ status: 'error', errorMessage: 'Unexpected runner shape' });
    } else {
      setView({ status: 'error', errorMessage: result.errorMessage });
    }
  }

  function flagBadge(value: boolean, labelKey: string): ReactElement {
    const cls = value
      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : 'bg-muted text-muted-foreground border-border';
    return (
      <Badge variant="outline" className={`text-xs ${cls}`}>
        {value ? '✓ ' : '— '}
        {t(labelKey)}
      </Badge>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('http_method_reference.lookup_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="http-method-input">
              {t('http_method_reference.method_label')}
            </Label>
            <div className="flex gap-2">
              <Input
                id="http-method-input"
                data-testid="http-method-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSearch();
                  }
                }}
                placeholder={t('http_method_reference.method_placeholder')}
                className="font-mono text-base max-w-[12rem] uppercase"
              />
              <Button
                data-testid="http-method-search"
                onClick={() => void handleSearch()}
                className="gap-2"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {t('http_method_reference.lookup_cta')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('http_method_reference.method_help')}
            </p>
          </div>
        </CardContent>
      </Card>

      {view.status === 'error' ? (
        <Alert variant="destructive" data-testid="http-method-error">
          <AlertTitle>{t('http_method_reference.not_found_title')}</AlertTitle>
          <AlertDescription className="break-words">{view.errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {view.status === 'one' ? (
        <Card data-testid="http-method-detail">
          <CardHeader>
            <div className="flex items-center gap-3 flex-wrap">
              <span
                className="font-mono text-3xl font-semibold tabular-nums"
                data-testid="http-method-detail-name"
              >
                {view.entry.method}
              </span>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-foreground" data-testid="http-method-detail-description">
              {view.entry.description}
            </p>
            <div className="flex flex-wrap gap-2">
              <span data-testid="http-method-detail-safe" data-value={view.entry.safe}>
                {flagBadge(view.entry.safe, 'http_method_reference.safe_label')}
              </span>
              <span data-testid="http-method-detail-idempotent" data-value={view.entry.idempotent}>
                {flagBadge(view.entry.idempotent, 'http_method_reference.idempotent_label')}
              </span>
              <span data-testid="http-method-detail-cacheable" data-value={view.entry.cacheable}>
                {flagBadge(view.entry.cacheable, 'http_method_reference.cacheable_label')}
              </span>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('http_method_reference.table_heading')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {view.status === 'loading' ? (
            <p className="text-sm text-muted-foreground" data-testid="http-method-loading">
              {t('shell.running_cta')}
            </p>
          ) : null}
          {view.status === 'all' ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm" data-testid="http-method-table">
                <thead className="bg-muted/30">
                  <tr>
                    <th className="text-left px-3 py-2 font-medium">
                      {t('http_method_reference.col_method')}
                    </th>
                    <th className="px-3 py-2 font-medium text-center">
                      {t('http_method_reference.safe_label')}
                    </th>
                    <th className="px-3 py-2 font-medium text-center">
                      {t('http_method_reference.idempotent_label')}
                    </th>
                    <th className="px-3 py-2 font-medium text-center">
                      {t('http_method_reference.cacheable_label')}
                    </th>
                    <th className="text-left px-3 py-2 font-medium hidden md:table-cell">
                      {t('http_method_reference.col_description')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.methods.map((m) => (
                    <tr
                      key={m.method}
                      className="border-t hover:bg-muted/20"
                      data-testid={`http-method-row-${m.method}`}
                    >
                      <td className="px-3 py-2 font-mono font-medium tabular-nums">
                        {m.method}
                      </td>
                      <td
                        className="px-3 py-2 text-center"
                        data-pass={m.safe}
                        data-testid={`http-method-${m.method}-safe`}
                      >
                        {m.safe ? '✓' : '—'}
                      </td>
                      <td
                        className="px-3 py-2 text-center"
                        data-pass={m.idempotent}
                        data-testid={`http-method-${m.method}-idempotent`}
                      >
                        {m.idempotent ? '✓' : '—'}
                      </td>
                      <td
                        className="px-3 py-2 text-center"
                        data-pass={m.cacheable}
                        data-testid={`http-method-${m.method}-cacheable`}
                      >
                        {m.cacheable ? '✓' : '—'}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground hidden md:table-cell">
                        {m.description}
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
