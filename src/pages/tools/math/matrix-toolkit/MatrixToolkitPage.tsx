// Matrix Toolkit (math.matrix_toolkit).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { mathRunner } from '@/lib/runners/math-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const OPS = ['add', 'subtract', 'multiply', 'transpose', 'determinant'];

export interface MatrixToolkitPageProps { category: PublicCategory; tool: PublicTool; }
export default function MatrixToolkitPage({ category, tool }: MatrixToolkitPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [a, setA] = useState('1 2 3\n4 5 6\n7 8 9');
  const [b, setB] = useState('1 0 0\n0 1 0\n0 0 1');
  const [op, setOp] = useState('transpose');
  const [out, setOut] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const needsB = op === 'add' || op === 'subtract' || op === 'multiply';
  async function run() {
    setErr(null);
    const inputs: Record<string, unknown> = { op, a };
    if (needsB) inputs.b = b;
    const r = await mathRunner.run({ toolId: 'math.matrix_toolkit', toolSlug: slug, inputs });
    if (r.ok) setOut(r.outputs as Record<string, unknown>); else { setOut(null); setErr(r.errorMessage); }
  }
  const result = out?.result;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5"><Label htmlFor="mt-op">{t('matrix_toolkit.op_label')}</Label>
            <Select value={op} onValueChange={setOp}>
              <SelectTrigger id="mt-op" data-testid="mt-op"><SelectValue /></SelectTrigger>
              <SelectContent>{OPS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className={needsB ? 'grid gap-3 sm:grid-cols-2' : ''}>
            <div className="space-y-1.5"><Label htmlFor="mt-a">{t('matrix_toolkit.matrix_a_label')}</Label>
              <Textarea id="mt-a" data-testid="mt-a" rows={6} value={a} onChange={(e) => setA(e.target.value)} className="font-mono text-sm" />
            </div>
            {needsB ? (
              <div className="space-y-1.5"><Label htmlFor="mt-b">{t('matrix_toolkit.matrix_b_label')}</Label>
                <Textarea id="mt-b" data-testid="mt-b" rows={6} value={b} onChange={(e) => setB(e.target.value)} className="font-mono text-sm" />
              </div>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">{t('matrix_toolkit.help')}</p>
          <Button onClick={run} size="lg" className="gap-2" data-testid="mt-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            {Array.isArray(result) ? (
              <pre className="rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="mt-result">{
                (result as unknown[][]).map((row) => row.map((v) => String(v).padStart(8)).join(' ')).join('\n')
              }</pre>
            ) : (
              <p className="font-mono text-2xl font-bold tabular-nums" data-testid="mt-result">{String(result)}</p>
            )}
          </CardContent></Card>
      ) : null}
    </div>
  );
}
