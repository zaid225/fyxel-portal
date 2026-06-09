// Sample Size Calculator (math.sample_size_calculator).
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

const CONFIDENCE_LEVELS = ['80', '85', '90', '95', '97', '99', '99.5', '99.9'];

export interface SampleSizeCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SampleSizeCalculatorPage({ category, tool }: SampleSizeCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [conf, setConf] = useState('95');
  const [moe, setMoe] = useState('5');
  const [prop, setProp] = useState('0.5');
  const [pop, setPop] = useState('');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  async function run() {
    const r = await mathRunner.run({ toolId: 'math.sample_size_calculator', toolSlug: slug,
      inputs: { confidence: Number(conf), margin_of_error: Number(moe), population_proportion: Number(prop), population_size: pop ? Number(pop) : 0 } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>);
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5"><Label htmlFor="ssc-c">{t('sample_size_calculator.confidence_label')}</Label>
              <Select value={conf} onValueChange={setConf}><SelectTrigger id="ssc-c" data-testid="ssc-c"><SelectValue /></SelectTrigger>
                <SelectContent>{CONFIDENCE_LEVELS.map((c) => <SelectItem key={c} value={c}>{c}%</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="ssc-m">{t('sample_size_calculator.moe_label')}</Label>
              <Input id="ssc-m" data-testid="ssc-m" type="number" step={0.1} value={moe} onChange={(e) => setMoe(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="ssc-p">{t('sample_size_calculator.proportion_label')}</Label>
              <Input id="ssc-p" data-testid="ssc-p" type="number" step={0.01} min={0.01} max={0.99} value={prop} onChange={(e) => setProp(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="ssc-N">{t('sample_size_calculator.population_label')}</Label>
              <Input id="ssc-N" data-testid="ssc-N" type="number" placeholder={t('sample_size_calculator.population_placeholder')} value={pop} onChange={(e) => setPop(e.target.value)} /></div>
          </div>
          <Button onClick={run} size="lg" className="gap-2" data-testid="ssc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border bg-muted/20 px-4 py-4 text-center"><dt className="text-xs uppercase text-muted-foreground">{t('sample_size_calculator.recommended_label')}</dt><dd className="font-mono text-5xl font-bold tabular-nums" data-testid="ssc-rec">{String(out.sample_size_recommended)}</dd></div>
              <div className="rounded-md border bg-muted/20 px-4 py-4 text-center"><dt className="text-xs uppercase text-muted-foreground">{t('sample_size_calculator.infinite_label')}</dt><dd className="font-mono text-5xl font-bold tabular-nums" data-testid="ssc-inf">{String(out.sample_size_infinite)}</dd></div>
            </div>
            <p className="mt-3 text-center text-xs font-mono text-muted-foreground">{String(out.formula)} · Z = {String(out.z_score)}</p>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
