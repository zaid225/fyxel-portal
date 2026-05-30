// Lorem Ipsum Generator page (TOOL-text.lorem_ipsum — phase-5-tool-builds-p0).
//
// What this is
// ─────────────────────────────────────────────────────────────────────────
// The "thin UI page" for the `text.lorem_ipsum` tool. Mounted by the
// dispatcher in `src/pages/tools/_shipped/index.ts`, which the generic
// `/tools/:category/:slug` route consults before falling back to the
// placeholder shell.
//
// Scope owned by this file
// ─────────────────────────────────────────────────────────────────────────
//   - Count <Input type="number"> + type <Select> (paragraphs/sentences/
//     words). Defaults mirror `TOOLS_INVENTORY.json#tools[?tool_id=='text.lorem_ipsum']`
//     byte-for-byte (`count=3`, `type=paragraphs`).
//   - Generate button → dispatches to the shared `text-runner` via direct
//     module import (not the registry barrel — same chunk-size win as the
//     case-converter ship).
//   - Output card with a Copy button.
//   - Inline error block when the runner returns `ok: false` (the only
//     surface is VALIDATION_FAILED for `count > 1000` or `count < 1`).
//
// Out of scope
// ─────────────────────────────────────────────────────────────────────────
//   - Start-with-canonical-"Lorem ipsum dolor sit amet" toggle — the
//     runner already begins each generation with the canonical first
//     words by virtue of how the LOREM_WORDS array is indexed; a "start
//     with" toggle would be UI sugar and is deferred to a follow-up if
//     real users complain.
//   - Draft/history/favorites/share/embed/bulk action bar — Batch 04 +
//     SHARING-01.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

/**
 * Inventory `inputs[1].options[]` — keep aligned with TOOLS_INVENTORY.json
 * and the runner's `loremIpsum()` switch. The smoke test in
 * `__tests__/LoremIpsumPage.test.tsx` pins the option count + ids so a
 * stray rename trips CI.
 */
const TYPE_OPTIONS = ['paragraphs', 'sentences', 'words'] as const;
type LoremType = (typeof TYPE_OPTIONS)[number];

/** Inventory `inputs[0].default = 3` and `inputs[1].default = 'paragraphs'` — keep aligned. */
const DEFAULT_COUNT = 3;
const DEFAULT_TYPE: LoremType = 'paragraphs';

/** Runner hard ceiling. UI clamps so the runner never has to return VALIDATION_FAILED for an obvious user mistake. */
const MAX_COUNT = 1000;
const MIN_COUNT = 1;

export interface LoremIpsumPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function LoremIpsumPage({ category, tool }: LoremIpsumPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <LoremIpsumBody toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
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

function LoremIpsumBody({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState<number>(DEFAULT_COUNT);
  const [type, setType] = useState<LoremType>(DEFAULT_TYPE);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ status: 'running', output: null, errorCode: null, errorMessage: null, durationMs: null });

    const result = await textRunner.run({
      toolId: 'text.lorem_ipsum',
      toolSlug: toolFullSlug,
      inputs: { count, type },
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

  function handleCountChange(raw: string) {
    if (raw === '') {
      setCount(MIN_COUNT);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n)) return;
    const clamped = Math.max(MIN_COUNT, Math.min(MAX_COUNT, Math.floor(n)));
    setCount(clamped);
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="lorem-ipsum-count">{t('lorem_ipsum.count_label')}</Label>
              <Input
                id="lorem-ipsum-count"
                data-testid="lorem-ipsum-count"
                type="number"
                inputMode="numeric"
                min={MIN_COUNT}
                max={MAX_COUNT}
                value={count}
                onChange={(e) => handleCountChange(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t('lorem_ipsum.count_help', { min: MIN_COUNT, max: MAX_COUNT })}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="lorem-ipsum-type">{t('lorem_ipsum.type_label')}</Label>
              <Select value={type} onValueChange={(v) => setType(v as LoremType)}>
                <SelectTrigger id="lorem-ipsum-type" data-testid="lorem-ipsum-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPE_OPTIONS.map((opt) => (
                    <SelectItem key={opt} value={opt}>
                      {t(`lorem_ipsum.type_options.${opt}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t('lorem_ipsum.type_help')}</p>
            </div>
          </div>
          <div>
            <Button
              data-testid="lorem-ipsum-run"
              size="lg"
              onClick={handleRun}
              disabled={isRunning}
              className="gap-2"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('shell.running_cta') : t('lorem_ipsum.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="lorem-ipsum-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? (
            <AlertDescription className="break-words">{state.errorMessage}</AlertDescription>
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
                data-testid="lorem-ipsum-output"
                className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-md border bg-muted/30 p-3 text-sm leading-relaxed"
              >
                {state.output}
              </pre>
              <div className="flex items-center justify-between gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleCopy}
                  data-testid="lorem-ipsum-copy"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? (
                  <span className="text-xs text-muted-foreground" data-testid="lorem-ipsum-duration">
                    {t('shell.duration_ms', { ms: Math.round(state.durationMs) })}
                  </span>
                ) : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="lorem-ipsum-output-placeholder">
              {t('shell.output_placeholder')}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
