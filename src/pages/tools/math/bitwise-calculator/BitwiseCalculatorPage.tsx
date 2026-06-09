// Bitwise Calculator (math.bitwise_calculator).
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

const OPS = ['and', 'or', 'xor', 'not', 'lshift', 'rshift', 'urshift'];

export interface BitwiseCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function BitwiseCalculatorPage({ category, tool }: BitwiseCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [a, setA] = useState('60');
  const [b, setB] = useState('13');
  const [op, setOp] = useState('and');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await mathRunner.run({ toolId: 'math.bitwise_calculator', toolSlug: slug, inputs: { a: Number(a), b: Number(b), op } });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else setErr(r.errorMessage);
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="bc-a">A</Label><Input id="bc-a" data-testid="bc-a" type="number" value={a} onChange={(e) => setA(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="bc-op">{t('bitwise_calculator.op_label')}</Label>
              <Select value={op} onValueChange={setOp}><SelectTrigger id="bc-op" data-testid="bc-op"><SelectValue /></SelectTrigger>
                <SelectContent>{OPS.map((o) => <SelectItem key={o} value={o}>{o.toUpperCase()}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1.5"><Label htmlFor="bc-b">B</Label><Input id="bc-b" data-testid="bc-b" type="number" value={b} onChange={(e) => setB(e.target.value)} disabled={op === 'not'} /></div>
          </div>
          <Button onClick={run} size="lg" className="gap-2" data-testid="bc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <dl className="space-y-2">
              <Row label={t('bitwise_calculator.decimal_label')} value={String(out.decimal)} testid="bc-dec" big />
              <Row label={t('bitwise_calculator.binary_label')} value={String(out.binary)} testid="bc-bin" />
              <Row label={t('bitwise_calculator.hex_label')} value={String(out.hex)} testid="bc-hex" />
              <Row label={t('bitwise_calculator.octal_label')} value={String(out.octal)} testid="bc-oct" />
            </dl>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
function Row({ label, value, testid, big }: { label: string; value: string; testid: string; big?: boolean }) {
  return (
    <div className="flex items-baseline gap-3 border-b pb-2 last:border-0">
      <dt className="w-24 text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className={`flex-1 font-mono break-all ${big ? 'text-2xl font-semibold' : 'text-sm'}`} data-testid={testid}>{value}</dd>
    </div>
  );
}
