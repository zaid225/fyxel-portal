// Number List Generator (generators.number_list_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const MODES = ['range', 'even', 'odd', 'primes', 'fibonacci'];

export interface NumberListGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function NumberListGeneratorPage({ category, tool }: NumberListGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; output: string; count: number | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', output: '', count: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [start, setStart] = useState('1');
  const [end, setEnd] = useState('100');
  const [step, setStep] = useState('1');
  const [mode, setMode] = useState('range');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.number_list_generator', toolSlug: slug, inputs: { start: Number(start), end: Number(end), step: Number(step), mode } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', output: typeof o.output === 'string' ? o.output : '', count: typeof o.count === 'number' ? o.count : null, ec: null, em: null });
    } else setState({ ...I, status: 'error', output: '', count: null, ec: r.errorCode, em: r.errorMessage });
  }
  async function copy() { try { await navigator.clipboard.writeText(state.output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="space-y-2"><Label htmlFor="nl-mode">{t('number_list_generator.mode_label')}</Label>
              <Select value={mode} onValueChange={setMode}>
                <SelectTrigger id="nl-mode" data-testid="nl-mode"><SelectValue /></SelectTrigger>
                <SelectContent>{MODES.map((m) => <SelectItem key={m} value={m}>{t(`number_list_generator.mode_options.${m}`)}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-2"><Label htmlFor="nl-start">{t('number_list_generator.start_label')}</Label>
              <Input id="nl-start" data-testid="nl-start" type="number" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="nl-end">{t('number_list_generator.end_label')}</Label>
              <Input id="nl-end" data-testid="nl-end" type="number" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="nl-step">{t('number_list_generator.step_label')}</Label>
              <Input id="nl-step" data-testid="nl-step" type="number" min={1} value={step} onChange={(e) => setStep(e.target.value)} disabled={mode === 'primes' || mode === 'fibonacci'} /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="nl-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.output ? (<>
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="nl-output">{state.output}</pre>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
              {state.count !== null ? <span className="text-xs text-muted-foreground" data-testid="nl-count">{t('number_list_generator.count_chip', { n: state.count })}</span> : null}
            </div>
          </>) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
