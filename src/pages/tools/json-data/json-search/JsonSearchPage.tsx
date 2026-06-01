// JSON Search page (json_data.json_search).
//
// Runner: { json, query, search_in?: 'both'|'key'|'value', case_sensitive?: bool, regex?: bool }
//   → { matches: [{ path, key?, value?, matched }], count }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Search } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

type SearchIn = 'both' | 'key' | 'value';

interface MatchRow {
  path: string;
  key?: string;
  value?: unknown;
  matched: 'key' | 'value';
}

export interface JsonSearchPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonSearchPage({ category, tool }: JsonSearchPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  matches: MatchRow[];
  count: number;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', matches: [], count: 0, errorCode: null, errorMessage: null, durationMs: null };

function formatValue(v: unknown): string {
  if (v === null) return 'null';
  if (typeof v === 'string') return JSON.stringify(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  try { return JSON.stringify(v); } catch { return String(v); }
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [query, setQuery] = useState('');
  const [searchIn, setSearchIn] = useState<SearchIn>('both');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_search',
      toolSlug: toolFullSlug,
      inputs: { json, query, search_in: searchIn, case_sensitive: caseSensitive, regex: useRegex },
    });
    if (result.ok) {
      const o = result.outputs as { matches?: MatchRow[]; count?: number };
      setState({
        status: 'success',
        matches: Array.isArray(o.matches) ? o.matches : [],
        count: typeof o.count === 'number' ? o.count : 0,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ status: 'error', matches: [], count: 0, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopyPath(path: string) {
    try { await navigator.clipboard.writeText(path); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-search-json">{t('json_search.json_label')}</Label>
            <Textarea
              id="json-search-json" data-testid="json-search-json" rows={8} value={json}
              onChange={(e) => setJson(e.target.value)} placeholder={t('json_search.json_placeholder')}
              className="resize-y font-mono text-xs" spellCheck={false}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="json-search-query">{t('json_search.query_label')}</Label>
              <Input
                id="json-search-query" data-testid="json-search-query" value={query}
                onChange={(e) => setQuery(e.target.value)} placeholder={t('json_search.query_placeholder')}
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="json-search-in">{t('json_search.search_in_label')}</Label>
              <Select value={searchIn} onValueChange={(v) => setSearchIn(v as SearchIn)}>
                <SelectTrigger id="json-search-in" data-testid="json-search-in">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="both">{t('json_search.search_in_options.both')}</SelectItem>
                  <SelectItem value="key">{t('json_search.search_in_options.key')}</SelectItem>
                  <SelectItem value="value">{t('json_search.search_in_options.value')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <div className="flex items-center gap-2">
              <Switch
                id="json-search-case" data-testid="json-search-case"
                checked={caseSensitive} onCheckedChange={setCaseSensitive}
              />
              <Label htmlFor="json-search-case" className="text-sm font-normal cursor-pointer">
                {t('json_search.case_label')}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="json-search-regex" data-testid="json-search-regex"
                checked={useRegex} onCheckedChange={setUseRegex}
              />
              <Label htmlFor="json-search-regex" className="text-sm font-normal cursor-pointer">
                {t('json_search.regex_label')}
              </Label>
            </div>
          </div>

          <Button data-testid="json-search-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Search className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('json_search.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-search-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <Badge variant={state.count > 0 ? 'default' : 'outline'} data-testid="json-search-count">
                  {t('json_search.count_chip', { count: state.count })}
                </Badge>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="json-search-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>

              {state.matches.length > 0 ? (
                <div className="overflow-hidden rounded-md border" data-testid="json-search-matches">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">{t('json_search.matched_col')}</th>
                        <th className="px-3 py-2 text-left font-medium">{t('json_search.path_col')}</th>
                        <th className="px-3 py-2 text-left font-medium">{t('json_search.value_col')}</th>
                        <th className="px-3 py-2 w-12"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.matches.map((row, idx) => (
                        <tr key={`${row.path}-${idx}`} className="border-t" data-testid={`json-search-row-${idx}`}>
                          <td className="px-3 py-1.5">
                            <Badge variant="outline" className="text-[10px]">
                              {row.matched === 'key' ? t('json_search.matched_key') : t('json_search.matched_value')}
                            </Badge>
                          </td>
                          <td className="px-3 py-1.5 font-mono break-all">{row.path}</td>
                          <td className="px-3 py-1.5 font-mono break-all text-muted-foreground">
                            {row.matched === 'value' && row.value !== undefined ? formatValue(row.value) : (row.key ?? '')}
                          </td>
                          <td className="px-3 py-1.5">
                            <Button
                              variant="ghost" size="sm" className="h-6 px-2"
                              onClick={() => handleCopyPath(row.path)}
                              data-testid={`json-search-copy-${idx}`}
                              aria-label="Copy path"
                            >
                              <Copy className="h-3 w-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="json-search-empty">
                  {t('json_search.no_matches')}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-search-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
