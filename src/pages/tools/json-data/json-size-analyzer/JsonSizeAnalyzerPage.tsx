// JSON Size Analyzer page (json_data.json_size_analyzer).
//
// Runner: { json } → { stats: { total_bytes, minified_bytes, depth,
// total_keys, total_values, array_count, object_count, string_count,
// number_count, boolean_count, null_count, largest_keys: [{path,bytes}] } }

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, BarChart3 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface SizeStats {
  total_bytes: number;
  minified_bytes: number;
  depth: number;
  total_keys: number;
  total_values: number;
  array_count: number;
  object_count: number;
  string_count: number;
  number_count: number;
  boolean_count: number;
  null_count: number;
  largest_keys: { path: string; bytes: number }[];
}

export interface JsonSizeAnalyzerPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonSizeAnalyzerPage({ category, tool }: JsonSizeAnalyzerPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  stats: SizeStats | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', stats: null, errorCode: null, errorMessage: null, durationMs: null };

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_size_analyzer',
      toolSlug: toolFullSlug,
      inputs: { json },
    });
    if (result.ok) {
      const o = result.outputs as { stats?: SizeStats };
      setState({ status: 'success', stats: o.stats ?? null, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ status: 'error', stats: null, errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  async function handleCopyPath(path: string) {
    try { await navigator.clipboard.writeText(path); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const stats = state.stats;
  const savedBytes = stats ? stats.total_bytes - stats.minified_bytes : 0;
  const savedPct = stats && stats.total_bytes > 0 ? (savedBytes / stats.total_bytes) * 100 : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-size-analyzer-json">{t('json_size_analyzer.json_label')}</Label>
            <Textarea
              id="json-size-analyzer-json" data-testid="json-size-analyzer-json" rows={10} value={json}
              onChange={(e) => setJson(e.target.value)} placeholder={t('json_size_analyzer.json_placeholder')}
              className="resize-y font-mono text-xs" spellCheck={false}
            />
            <p className="text-xs text-muted-foreground">{t('json_size_analyzer.help')}</p>
          </div>
          <Button data-testid="json-size-analyzer-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('json_size_analyzer.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-size-analyzer-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && stats !== null ? (
            <>
              {/* Top size summary */}
              <div className="grid gap-3 sm:grid-cols-3">
                <SummaryTile label={t('json_size_analyzer.total_label')} value={formatBytes(stats.total_bytes)} testId="json-size-total" />
                <SummaryTile label={t('json_size_analyzer.minified_label')} value={formatBytes(stats.minified_bytes)} testId="json-size-minified" />
                <SummaryTile
                  label={t('json_size_analyzer.saved_label')}
                  value={`${formatBytes(savedBytes)} (${savedPct.toFixed(1)}%)`}
                  testId="json-size-saved"
                  tone="emerald"
                />
              </div>

              {/* Counts grid */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                <CountChip label={t('json_size_analyzer.depth_label')} value={stats.depth} testId="json-size-depth" />
                <CountChip label={t('json_size_analyzer.keys_label')} value={stats.total_keys} testId="json-size-keys" />
                <CountChip label={t('json_size_analyzer.values_label')} value={stats.total_values} testId="json-size-values" />
                <CountChip label={t('json_size_analyzer.objects_label')} value={stats.object_count} testId="json-size-objects" />
                <CountChip label={t('json_size_analyzer.arrays_label')} value={stats.array_count} testId="json-size-arrays" />
                <CountChip label={t('json_size_analyzer.strings_label')} value={stats.string_count} testId="json-size-strings" />
                <CountChip label={t('json_size_analyzer.numbers_label')} value={stats.number_count} testId="json-size-numbers" />
                <CountChip label={t('json_size_analyzer.booleans_label')} value={stats.boolean_count + stats.null_count} testId="json-size-booleans" />
              </div>

              {/* Largest keys table */}
              {stats.largest_keys.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold">{t('json_size_analyzer.largest_heading')}</h3>
                  <div className="overflow-hidden rounded-md border" data-testid="json-size-largest-table">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">{t('json_size_analyzer.path_col')}</th>
                          <th className="px-3 py-2 text-right font-medium">{t('json_size_analyzer.size_col')}</th>
                          <th className="px-3 py-2 w-12"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {stats.largest_keys.map((row, idx) => (
                          <tr key={`${row.path}-${idx}`} className="border-t">
                            <td className="px-3 py-1.5 font-mono break-all">{row.path}</td>
                            <td className="px-3 py-1.5 text-right tabular-nums">{formatBytes(row.bytes)}</td>
                            <td className="px-3 py-1.5">
                              <Button
                                variant="ghost" size="sm" className="h-6 px-2"
                                onClick={() => handleCopyPath(row.path)}
                                data-testid={`json-size-copy-${idx}`}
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
                </div>
              ) : null}

              {state.durationMs !== null ? (
                <span className="text-xs text-muted-foreground" data-testid="json-size-analyzer-duration">
                  {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                </span>
              ) : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-size-analyzer-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryTile({ label, value, testId, tone }: { label: string; value: string; testId: string; tone?: 'emerald' }) {
  const toneCls = tone === 'emerald' ? 'border-emerald-500/30 bg-emerald-500/5' : '';
  return (
    <div className={`rounded-md border p-3 ${toneCls}`} data-testid={testId}>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function CountChip({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <Badge variant="outline" className="flex items-center justify-between gap-2 px-2 py-1.5 font-normal" data-testid={testId}>
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums font-semibold">{value}</span>
    </Badge>
  );
}
