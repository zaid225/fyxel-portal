// Geometry Calculator (math.geometry_calculator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const SHAPES = ['circle', 'rectangle', 'square', 'triangle', 'sphere', 'cube', 'cylinder'];
// Required fields per shape
const FIELDS: Record<string, string[]> = {
  circle: ['radius'],
  rectangle: ['width', 'height'],
  square: ['side'],
  triangle: ['a', 'b', 'c'],
  sphere: ['radius'],
  cube: ['side'],
  cylinder: ['radius', 'height'],
};

export interface GeometryCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function GeometryCalculatorPage({ category, tool }: GeometryCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [shape, setShape] = useState('circle');
  const [values, setValues] = useState<Record<string, string>>({ radius: '5' });
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  function setField(key: string, v: string) { setValues((s) => ({ ...s, [key]: v })); }
  function onShapeChange(s: string) {
    setShape(s);
    const next: Record<string, string> = {};
    for (const k of FIELDS[s] ?? []) next[k] = '5';
    setValues(next);
    setOut(null);
  }
  async function run() {
    setErr(null);
    const inputs: Record<string, unknown> = { shape };
    for (const k of FIELDS[shape] ?? []) inputs[k] = Number(values[k] ?? 0);
    const r = await mathRunner.run({ toolId: 'math.geometry_calculator', toolSlug: slug, inputs });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="gc-shape">{t('geometry_calculator.shape_label')}</Label>
            <Select value={shape} onValueChange={onShapeChange}>
              <SelectTrigger id="gc-shape" data-testid="gc-shape"><SelectValue /></SelectTrigger>
              <SelectContent>{SHAPES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(FIELDS[shape] ?? []).map((f) => (
              <div key={f} className="space-y-1.5"><Label htmlFor={`gc-${f}`} className="text-xs">{f}</Label>
                <Input id={`gc-${f}`} data-testid={`gc-${f}`} type="number" min={0} step="any" value={values[f] ?? ''} onChange={(e) => setField(f, e.target.value)} />
              </div>
            ))}
          </div>
          <Button onClick={run} size="lg" className="gap-2" data-testid="gc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="gc-out">
              {Object.entries(out).filter(([k]) => k !== 'shape').map(([k, v]) => (
                <div key={k} className="rounded-md border bg-muted/10 px-3 py-2">
                  <dt className="text-xs uppercase text-muted-foreground">{k}</dt>
                  <dd className="font-mono tabular-nums text-sm" data-testid={`gc-${k}`}>{typeof v === 'number' ? v.toFixed(4).replace(/\.?0+$/, '') : String(v)}</dd>
                </div>
              ))}
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
