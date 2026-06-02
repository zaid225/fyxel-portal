// JSON-LD Validator page (seo.jsonld_validator).
//
// Runner: { input | text | json } →
//   { source: 'json'|'html', block_count, findings: [{level, path, message}], summary, parsed }
// Pure client-side — validates JSON-LD structure + schema.org Rich Results required props.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, ShieldCheck, AlertCircle, AlertTriangle, Info, FileJson } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Finding {
  level: 'error' | 'warning' | 'info';
  path: string;
  message: string;
}

interface RunSummary {
  errors: number;
  warnings: number;
  info: number;
}

const SAMPLE_JSONLD = `{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "JSON-LD validator demo",
  "author": { "@type": "Person", "name": "Ada Lovelace" },
  "datePublished": "2026-01-01",
  "image": "https://example.com/cover.jpg"
}`;

export interface JsonldValidatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonldValidatorPage({ category, tool }: JsonldValidatorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  source: 'json' | 'html' | null;
  blockCount: number;
  findings: Finding[];
  summary: RunSummary | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle', source: null, blockCount: 0, findings: [],
  summary: null, errorCode: null, errorMessage: null, durationMs: null,
};

function isFinding(v: unknown): v is Finding {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (o.level === 'error' || o.level === 'warning' || o.level === 'info')
    && typeof o.path === 'string' && typeof o.message === 'string';
}

function Body({ toolFullSlug }: { toolFullSlug: string }) {
  const { t } = useTranslation('tools');
  const [input, setInput] = useState(SAMPLE_JSONLD);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.jsonld_validator',
      toolSlug: toolFullSlug,
      inputs: { input },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        source: o.source === 'html' || o.source === 'json' ? o.source : null,
        blockCount: typeof o.block_count === 'number' ? o.block_count : 0,
        findings: Array.isArray(o.findings) ? (o.findings as unknown[]).filter(isFinding) : [],
        summary: (o.summary && typeof o.summary === 'object')
          ? o.summary as RunSummary : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const isValid = state.status === 'success' && state.summary !== null && state.summary.errors === 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="jsonld-validator-input">{t('jsonld_validator.input_label')}</Label>
            <Textarea
              id="jsonld-validator-input" data-testid="jsonld-validator-input" rows={12} value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={t('jsonld_validator.input_placeholder')}
              className="resize-y font-mono text-xs" spellCheck={false}
            />
            <p className="text-xs text-muted-foreground">{t('jsonld_validator.input_help')}</p>
          </div>
          <Button data-testid="jsonld-validator-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
            <Play className="h-4 w-4" aria-hidden="true" />
            {isRunning ? t('shell.running_cta') : t('jsonld_validator.run_cta')}
          </Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="jsonld-validator-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'success' && state.summary !== null ? (
            <>
              <div
                data-testid="jsonld-validator-verdict"
                data-is-valid={isValid ? 'true' : 'false'}
                className={`flex items-center gap-3 rounded-md border p-4 ${isValid ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-rose-500/30 bg-rose-500/5'}`}
              >
                {isValid ? (
                  <ShieldCheck className="h-8 w-8 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-8 w-8 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                )}
                <div className="flex-1">
                  <div className={`text-lg font-semibold ${isValid ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300'}`}>
                    {isValid ? t('jsonld_validator.verdict_valid') : t('jsonld_validator.verdict_invalid')}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {t('jsonld_validator.source_chip', {
                      source: state.source === 'html' ? 'HTML' : 'JSON',
                      blocks: state.blockCount,
                    })}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="outline" className="gap-1.5" data-testid="jsonld-validator-errors">
                  <AlertCircle className="h-3 w-3 text-rose-500" /> {t('jsonld_validator.errors_chip', { count: state.summary.errors })}
                </Badge>
                <Badge variant="outline" className="gap-1.5" data-testid="jsonld-validator-warnings">
                  <AlertTriangle className="h-3 w-3 text-amber-500" /> {t('jsonld_validator.warnings_chip', { count: state.summary.warnings })}
                </Badge>
                {state.summary.info > 0 ? (
                  <Badge variant="outline" className="gap-1.5" data-testid="jsonld-validator-info">
                    <Info className="h-3 w-3 text-blue-500" /> {t('jsonld_validator.info_chip', { count: state.summary.info })}
                  </Badge>
                ) : null}
                {state.durationMs !== null ? (
                  <span className="text-muted-foreground ml-auto" data-testid="jsonld-validator-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>

              {state.findings.length > 0 ? (
                <div className="space-y-2" data-testid="jsonld-validator-findings">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('jsonld_validator.findings_heading')}
                  </Label>
                  <div className="space-y-1.5">
                    {state.findings.map((f, idx) => (
                      <div
                        key={`${f.path}-${idx}`}
                        data-testid={`jsonld-validator-finding-${idx}`}
                        data-level={f.level}
                        className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                          f.level === 'error' ? 'border-rose-500/30 bg-rose-500/5' :
                          f.level === 'warning' ? 'border-amber-500/30 bg-amber-500/5' :
                          'border-blue-500/30 bg-blue-500/5'
                        }`}
                      >
                        {f.level === 'error' ? <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" /> :
                         f.level === 'warning' ? <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" /> :
                         <Info className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />}
                        <div className="flex-1 space-y-1">
                          <div className="font-mono text-[10px] text-muted-foreground">{f.path}</div>
                          <div>{f.message}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground flex items-center gap-2" data-testid="jsonld-validator-clean">
                  <FileJson className="h-4 w-4" />
                  {t('jsonld_validator.no_findings')}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="jsonld-validator-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
