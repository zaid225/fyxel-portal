// Token Counter (ai.token_counter) — LOCAL (no AI call, uses gpt-tokenizer).
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ToolInputFooter } from '@/components/tools/ToolInputFooter';
import { aiRunner } from '@/lib/runners/ai-runner';
import { useToolTextForm } from '@/hooks/useToolTextForm';
import { makeTextSchema, TEXT_TOOL_MAX } from '@/lib/schemas/tool-input';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODELS = ['gpt-4', 'gpt-3.5-turbo', 'claude-3', 'gemini-2.0-flash', 'llama-3.3'] as const;

export interface TokenCounterPageProps { category: PublicCategory; tool: PublicTool; }
export default function TokenCounterPage({ category, tool }: TokenCounterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; tokens: number | null; chars: number | null; words: number | null; cpt: number | null; ec: string | null; em: string | null; ms: number | null; }
const I: S = { status: 'idle', tokens: null, chars: null, words: null, cpt: null, ec: null, em: null, ms: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const schema = useMemo(() => z.object({ text: makeTextSchema() }), []);
  const { values, setField, errors, isValid, getSubmitValues } = useToolTextForm<{ text: string }>({
    schema,
    defaultValues: { text: '' },
  });
  const text = values.text;
  const [model, setModel] = useState('gpt-4');
  const [state, setState] = useState<S>(I);
  async function run() {
    if (!isValid) return;
    const submitText = getSubmitValues().text;
    setState({ ...I, status: 'running' });
    const r = await aiRunner.run({ toolId: 'ai.token_counter', toolSlug: slug, inputs: { text: submitText, model } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success',
        tokens: typeof o.tokens === 'number' ? o.tokens : null,
        chars: typeof o.characters === 'number' ? o.characters : null,
        words: typeof o.words === 'number' ? o.words : null,
        cpt: typeof o.chars_per_token === 'number' ? o.chars_per_token : null,
        ec: null, em: null, ms: r.durationMs });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage, ms: r.durationMs });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="tc-text">{t('token_counter.text_label')}</Label>
            <Textarea id="tc-text" data-testid="tc-text" rows={10} value={text} onChange={(e) => setField('text', e.target.value)} className="resize-y" />
            <ToolInputFooter value={text} max={TEXT_TOOL_MAX} errorKey={errors.text} testidPrefix="tc" />
          </div>
          <div className="space-y-2 sm:w-1/2"><Label htmlFor="tc-model">{t('token_counter.model_label')}</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger id="tc-model" data-testid="tc-model"><SelectValue /></SelectTrigger>
              <SelectContent>{MODELS.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{t('token_counter.model_help')}</p>
          </div>
          <Button onClick={run} disabled={!isValid || state.status === 'running'} size="lg" className="gap-2" data-testid="tc-run"><Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive" data-testid="tc-error"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription className="break-words">{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.status === 'success' && state.tokens !== null ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-md border bg-primary/5 px-3 py-3 text-center">
                <dt className="text-xs uppercase text-muted-foreground">{t('token_counter.tokens_label')}</dt>
                <dd className="font-mono text-3xl tabular-nums" data-testid="tc-tokens">{state.tokens}</dd>
              </div>
              <div className="rounded-md border bg-muted/20 px-3 py-3 text-center">
                <dt className="text-xs uppercase text-muted-foreground">{t('token_counter.chars_label')}</dt>
                <dd className="font-mono text-2xl tabular-nums" data-testid="tc-chars">{state.chars}</dd>
              </div>
              <div className="rounded-md border bg-muted/20 px-3 py-3 text-center">
                <dt className="text-xs uppercase text-muted-foreground">{t('token_counter.words_label')}</dt>
                <dd className="font-mono text-2xl tabular-nums" data-testid="tc-words">{state.words}</dd>
              </div>
              <div className="rounded-md border bg-muted/20 px-3 py-3 text-center">
                <dt className="text-xs uppercase text-muted-foreground">{t('token_counter.cpt_label')}</dt>
                <dd className="font-mono text-2xl tabular-nums" data-testid="tc-cpt">{state.cpt}</dd>
              </div>
            </dl>
          ) : <p className="text-sm text-muted-foreground" data-testid="tc-placeholder">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
