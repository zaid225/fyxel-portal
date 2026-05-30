// JS Minifier page (TOOL-code.js_minify — phase-5-tool-builds-p1).
//
// Thin UI on the freshly-promoted `code-formatter.jsMinify` handler.
// Lazy-imports terser (~250 KB) inside the handler — same pattern as
// js_beautify (js-beautify), markdown_preview (marked + dompurify),
// html_to_markdown (turndown).
//
// Runner contract (`src/lib/runners/code-formatter.ts:jsMinify`):
//   - Required `code: string`. Missing → VALIDATION_FAILED.
//   - `mangle: boolean` default true (renames vars to single chars).
//   - `compress: boolean` default true (dead-code + constant folding).
//   - `ecma: 5|2015|...|2020` default 2020 (target syntax level).
//   - Invalid JS → VALIDATION_FAILED with terser parse error.
//   - Output: `{ code, byte_size, original_byte_size, reduction_pct }`.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Download, Sparkles } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { codeFormatterRunner } from '@/lib/runners/code-formatter';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const ECMA_OPTIONS = ['5', '2015', '2016', '2017', '2018', '2019', '2020'] as const;
type EcmaOption = (typeof ECMA_OPTIONS)[number];
const DEFAULT_ECMA: EcmaOption = '2020';

export interface JsMinifyPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsMinifyPage({ category, tool }: JsMinifyPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsMinifyBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  code: string | null;
  byteSize: number | null;
  originalByteSize: number | null;
  reductionPct: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  code: null,
  byteSize: null,
  originalByteSize: null,
  reductionPct: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function readString(outputs: unknown, key: string): string | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'string' ? v : null;
}

function readNumber(outputs: unknown, key: string): number | null {
  if (!outputs || typeof outputs !== 'object') return null;
  const v = (outputs as Record<string, unknown>)[key];
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function JsMinifyBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [code, setCode] = useState('');
  const [mangle, setMangle] = useState(true);
  const [compress, setCompress] = useState(true);
  const [ecma, setEcma] = useState<EcmaOption>(DEFAULT_ECMA);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await codeFormatterRunner.run({
      toolId: 'code.js_minify',
      toolSlug: toolFullSlug,
      inputs: { code, mangle, compress, ecma: Number(ecma) },
    });
    if (result.ok) {
      setState({
        status: 'success',
        code: readString(result.outputs, 'code'),
        byteSize: readNumber(result.outputs, 'byte_size'),
        originalByteSize: readNumber(result.outputs, 'original_byte_size'),
        reductionPct: readNumber(result.outputs, 'reduction_pct'),
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        code: null,
        byteSize: null,
        originalByteSize: null,
        reductionPct: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.code === null) return;
    try {
      await navigator.clipboard.writeText(state.code);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const downloadHref =
    state.code !== null
      ? `data:application/javascript;charset=utf-8,${encodeURIComponent(state.code)}`
      : '#';

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  const showOutput = state.status === 'success' && state.code !== null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="js-minify-code">{t('js_minify.code_label')}</Label>
            <Textarea
              id="js-minify-code"
              data-testid="js-minify-code"
              rows={10}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('js_minify.code_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('js_minify.code_help')}</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex items-start gap-3">
              <Checkbox
                id="js-minify-mangle"
                data-testid="js-minify-mangle"
                checked={mangle}
                onCheckedChange={(v) => setMangle(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="js-minify-mangle" className="cursor-pointer">
                  {t('js_minify.mangle_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('js_minify.mangle_help')}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Checkbox
                id="js-minify-compress"
                data-testid="js-minify-compress"
                checked={compress}
                onCheckedChange={(v) => setCompress(v === true)}
              />
              <div className="space-y-1 leading-none">
                <Label htmlFor="js-minify-compress" className="cursor-pointer">
                  {t('js_minify.compress_label')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {t('js_minify.compress_help')}
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="js-minify-ecma">{t('js_minify.ecma_label')}</Label>
              <Select value={ecma} onValueChange={(v) => setEcma(v as EcmaOption)}>
                <SelectTrigger id="js-minify-ecma" data-testid="js-minify-ecma">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ECMA_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`js_minify.ecma_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('js_minify.ecma_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="js-minify-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('js_minify.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="js-minify-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words font-mono text-xs">
              {state.errorMessage}
            </AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {showOutput && state.code !== null ? (
            <>
              <pre
                data-testid="js-minify-output"
                aria-label={t('js_minify.code_aria')}
                className="max-h-[28rem] overflow-auto rounded-md border bg-muted/30 p-3 text-xs font-mono"
              >
                <code>{state.code}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    data-testid="js-minify-copy"
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={handleCopy}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t('shell.copy_output')}
                  </Button>
                  <Button asChild variant="outline" size="sm" className="gap-2">
                    <a
                      data-testid="js-minify-download"
                      href={downloadHref}
                      download="minified.js"
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('js_minify.download_cta')}
                    </a>
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  {state.originalByteSize !== null ? (
                    <span data-testid="js-minify-original-chip">
                      {t('js_minify.original_chip', { bytes: state.originalByteSize })}
                    </span>
                  ) : null}
                  {state.byteSize !== null ? (
                    <span data-testid="js-minify-minified-chip">
                      {t('js_minify.minified_chip', { bytes: state.byteSize })}
                    </span>
                  ) : null}
                  {state.reductionPct !== null ? (
                    <span data-testid="js-minify-reduction-chip">
                      {t('js_minify.reduction_chip', { percent: state.reductionPct })}
                    </span>
                  ) : null}
                  {state.durationMs !== null ? (
                    <span data-testid="js-minify-duration">
                      {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                    </span>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p
              className="text-sm text-muted-foreground"
              data-testid="js-minify-output-placeholder"
            >
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
