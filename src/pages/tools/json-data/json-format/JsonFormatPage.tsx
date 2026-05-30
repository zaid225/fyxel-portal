// JSON Formatter page (TOOL-json_data.json_format — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `json_data.json_format` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`, which the generic
// `/tools/:category/:slug` route consults before falling back to the
// placeholder shell. First shipped tool in the `json_data` category —
// establishes the page-folder convention (`pages/tools/json-data/<slug>/`).
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Textarea (`json`) + indent <Select> (`2` | `4` | `tab`). Defaults
//     mirror `TOOLS_INVENTORY.json#tools[?tool_id=='json_data.json_format']`
//     byte-for-byte (`indent='2'`; `json` has no default — the user
//     provides it).
//   - Format button → dispatches to `json_data-runner` via direct module
//     import (same chunk-size win as the other shipped tools).
//   - Output card with a Copy button.
//   - Inline error block when the runner returns `ok: false` — the
//     `jsonFormat()` handler in `json_data-runner.ts` raises
//     `VALIDATION_FAILED` for empty input or `JSON.parse` failures. The
//     UI surfaces the runner's `errorMessage` verbatim so users see the
//     exact parse error ("Unexpected token } in JSON at position 42").
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Tree view of the parsed JSON — `jsonDataRunner` has a separate
//     `json_tree` handler (and matching TOOL-* task) for that surface.
//   - Inline editor with syntax highlighting (textarea is sufficient for
//     the P0 ship; a Monaco-style editor lands when the larger json_tree
//     / jsonpath_tester pages need it).
//   - Draft/history/favorites/share/embed/bulk action bar — Batch 04 +
//     SHARING-01.
//   - Keyboard shortcuts (Ctrl+Enter run) — §30 PRD-15 follow-up.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { jsonDataRunner } from '@/lib/runners/json_data-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/**
 * Inventory `inputs[1].options[]` — keep aligned with TOOLS_INVENTORY.json
 * and the runner's `jsonFormat()` indent handling. The smoke test pins
 * the option count + ids so a stray rename trips CI.
 */
const INDENT_OPTIONS = ['2', '4', 'tab'] as const;
type IndentOption = (typeof INDENT_OPTIONS)[number];

/** Inventory `inputs[1].default = '2'` — keep aligned. */
const DEFAULT_INDENT: IndentOption = '2';

export interface JsonFormatPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function JsonFormatPage({ category, tool }: JsonFormatPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <JsonFormatBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps {
  toolFullSlug: string;
}

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  output: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}

const INITIAL: RunState = {
  status: 'idle',
  output: null,
  errorCode: null,
  errorMessage: null,
  durationMs: null,
};

function JsonFormatBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState('');
  const [indent, setIndent] = useState<IndentOption>(DEFAULT_INDENT);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await jsonDataRunner.run({
      toolId: 'json_data.json_format',
      toolSlug: toolFullSlug,
      inputs: { json, indent },
    });

    if (result.ok) {
      const outputText = typeof result.outputs.text === 'string' ? result.outputs.text : '';
      setState({
        status: 'success',
        output: outputText,
        errorCode: null,
        errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error',
        output: null,
        errorCode: result.errorCode,
        errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }

  async function handleCopy() {
    if (state.output === null) return;
    try {
      await navigator.clipboard.writeText(state.output);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  const isRunning = state.status === 'running';
  const errorBlurb =
    state.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : state.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="json-format-input">{t('json_format.json_label')}</Label>
            <Textarea
              id="json-format-input"
              data-testid="json-format-input"
              rows={10}
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder={t('json_format.json_placeholder')}
              spellCheck={false}
              className="resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">{t('json_format.json_help')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="json-format-indent">{t('json_format.indent_label')}</Label>
            <Select value={indent} onValueChange={(v) => setIndent(v as IndentOption)}>
              <SelectTrigger id="json-format-indent" data-testid="json-format-indent" className="w-full sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDENT_OPTIONS.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {t(`json_format.indent_options.${opt}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('json_format.indent_help')}</p>
          </div>
          <div>
            <Button
              data-testid="json-format-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('json_format.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="json-format-error">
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
          {state.status === 'success' && state.output !== null ? (
            <>
              <pre
                data-testid="json-format-output"
                className="max-h-[32rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm font-mono leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="json-format-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="json-format-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="json-format-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
