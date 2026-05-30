// String Length page (TOOL-text.string_length — phase-5-tool-builds-p1).
//
// Counter-style page (4 chips). Auto-runs on textarea changes (300ms
// debounce, same pacing as CharacterCounter / WordCounter). Runner:
//   { text } → { counts: { characters, characters_no_spaces,
//                          bytes_utf8, bytes_utf16 } }
//
// Differs from character_counter by adding `bytes_utf16` (2 bytes per
// JS string code unit) — useful for sizing JavaScript-native string
// allocations / IndexedDB quota math.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const COUNT_KEYS = [
  'characters',
  'characters_no_spaces',
  'bytes_utf8',
  'bytes_utf16',
] as const;
type CountKey = (typeof COUNT_KEYS)[number];
const DEBOUNCE_MS = 300;

export interface StringLengthPageProps { category: PublicCategory; tool: PublicTool; }
export default function StringLengthPage({ category, tool }: StringLengthPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
type Counts = Readonly<Record<CountKey, number>>;
const ZERO_COUNTS: Counts = Object.freeze({
  characters: 0, characters_no_spaces: 0, bytes_utf8: 0, bytes_utf16: 0,
});

interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  counts: Counts;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = {
  status: 'idle', counts: ZERO_COUNTS,
  errorCode: null, errorMessage: null, durationMs: null,
};

function normaliseCounts(raw: unknown): Counts {
  const source = raw && typeof raw === 'object'
    ? ((raw as Record<string, unknown>).counts ?? raw)
    : null;
  if (!source || typeof source !== 'object') return ZERO_COUNTS;
  const src = source as Record<string, unknown>;
  const out = { ...ZERO_COUNTS } as Record<CountKey, number>;
  for (const k of COUNT_KEYS) {
    const v = src[k];
    out[k] = typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }
  return Object.freeze(out);
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');
  const [state, setState] = useState<RunState>(INITIAL);

  const runForText = useCallback(async (value: string) => {
    setState((s) => ({ ...s, status: 'running' }));
    const result = await textRunner.run({
      toolId: 'text.string_length',
      toolSlug: toolFullSlug,
      inputs: { text: value },
    });
    if (result.ok) {
      setState({
        status: 'success',
        counts: normaliseCounts(result.outputs),
        errorCode: null, errorMessage: null,
        durationMs: result.durationMs,
      });
    } else {
      setState({
        status: 'error', counts: ZERO_COUNTS,
        errorCode: result.errorCode, errorMessage: result.errorMessage,
        durationMs: result.durationMs,
      });
    }
  }, [toolFullSlug]);

  useEffect(() => {
    const handle = window.setTimeout(() => { void runForText(text); }, DEBOUNCE_MS);
    return () => window.clearTimeout(handle);
  }, [text, runForText]);

  const copyText = useMemo(() => {
    return COUNT_KEYS.map((k) => `${t(`string_length.counts.${k}`)}: ${state.counts[k]}`).join('\n');
  }, [state.counts, t]);

  async function handleCopy() {
    try { await navigator.clipboard.writeText(copyText); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }

  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation')
    : state.errorCode === 'NOT_IMPLEMENTED' ? t('shell.error_not_implemented') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="string-length-text">{t('string_length.text_label')}</Label>
            <Textarea id="string-length-text" data-testid="string-length-text" rows={8} value={text}
              onChange={(e) => setText(e.target.value)} placeholder={t('string_length.text_placeholder')}
              className="resize-y" />
            <p className="text-xs text-muted-foreground">{t('string_length.text_help')}</p>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="string-length-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="string-length-counts">
            {COUNT_KEYS.map((k) => (
              <div key={k} className="rounded-md border bg-muted/20 px-3 py-2"
                data-testid={`string-length-count-${k}`}>
                <dt className="text-xs text-muted-foreground">{t(`string_length.counts.${k}`)}</dt>
                <dd className="font-mono text-2xl tabular-nums">{state.counts[k].toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <Button variant="outline" size="sm" onClick={handleCopy} data-testid="string-length-copy" className="gap-2">
            <Copy className="h-4 w-4" aria-hidden="true" />
            {t('string_length.copy_counts')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
