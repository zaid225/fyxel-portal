// Dice Roller (generators.dice_roller).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const PRESETS = ['1d20', '2d6', '4d6+2', '2d20kh1', '3d6!', '1d100'];

export interface DiceRollerPageProps { category: PublicCategory; tool: PublicTool; }
export default function DiceRollerPage({ category, tool }: DiceRollerPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface Brk { expr: string; rolls: number[]; subtotal: number }
interface S { status: 'idle' | 'running' | 'success' | 'error'; total: number | null; rolls: number[]; brk: Brk[]; ec: string | null; em: string | null; }
const I: S = { status: 'idle', total: null, rolls: [], brk: [], ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [notation, setNotation] = useState('1d20');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.dice_roller', toolSlug: slug, inputs: { notation } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', total: typeof o.total === 'number' ? o.total : null, rolls: Array.isArray(o.rolls) ? o.rolls as number[] : [], brk: Array.isArray(o.breakdown) ? o.breakdown as Brk[] : [], ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="dr-not">{t('dice_roller.notation_label')}</Label>
            <Input id="dr-not" data-testid="dr-not" value={notation} onChange={(e) => setNotation(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('dice_roller.notation_help')}</p>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (<button key={p} type="button" onClick={() => setNotation(p)} className="rounded-md border bg-card px-2 py-0.5 text-xs hover:bg-muted" data-testid={`dr-preset-${p}`}>{p}</button>))}
            </div>
          </div>
          <Button onClick={run} disabled={!notation || state.status === 'running'} size="lg" className="gap-2" data-testid="dr-run"><Play className="h-4 w-4" />{t('dice_roller.roll_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.total !== null ? (
            <div className="space-y-3">
              <p className="font-mono text-5xl font-bold tabular-nums" data-testid="dr-total">{state.total}</p>
              {state.brk.length > 0 ? (
                <ul className="space-y-1 text-sm" data-testid="dr-breakdown">
                  {state.brk.map((b, i) => (<li key={i} className="font-mono"><span className="text-muted-foreground">{b.expr}:</span> [{b.rolls.join(', ')}] = <span className="font-semibold">{b.subtotal}</span></li>))}
                </ul>
              ) : null}
            </div>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
