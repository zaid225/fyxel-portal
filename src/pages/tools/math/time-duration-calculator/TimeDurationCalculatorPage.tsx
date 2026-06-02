// Time Duration Calculator (math.time_duration_calculator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const UNITS = ['nanoseconds', 'microseconds', 'milliseconds', 'seconds', 'minutes', 'hours', 'days', 'weeks', 'months', 'years'];

export interface TimeDurationCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function TimeDurationCalculatorPage({ category, tool }: TimeDurationCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [value, setValue] = useState('1');
  const [unit, setUnit] = useState('hours');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  async function run() {
    const r = await mathRunner.run({ toolId: 'math.time_duration_calculator', toolSlug: slug, inputs: { value: Number(value), unit } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>);
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="tdc-v">{t('time_duration_calculator.value_label')}</Label><Input id="tdc-v" data-testid="tdc-v" type="number" value={value} onChange={(e) => setValue(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tdc-u">{t('time_duration_calculator.unit_label')}</Label>
              <Select value={unit} onValueChange={setUnit}><SelectTrigger id="tdc-u" data-testid="tdc-u"><SelectValue /></SelectTrigger>
                <SelectContent>{UNITS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent></Select></div>
          </div>
          <Button onClick={run} size="lg" className="gap-2" data-testid="tdc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="tdc-out">
              {UNITS.map((u) => {
                const v = out[u] as number | undefined;
                if (v === undefined) return null;
                return (
                  <div key={u} className="rounded-md border bg-muted/20 px-3 py-2">
                    <dt className="text-xs uppercase text-muted-foreground">{u}</dt>
                    <dd className="font-mono tabular-nums" data-testid={`tdc-${u}`}>{v.toLocaleString('en-US', { maximumFractionDigits: 6 })}</dd>
                  </div>
                );
              })}
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
