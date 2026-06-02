// Random MAC Generator (networking.random_mac_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RandomMacGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomMacGeneratorPage({ category, tool }: RandomMacGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [count, setCount] = useState('5');
  const [sep, setSep] = useState(':');
  const [macs, setMacs] = useState<string[]>([]);
  async function run() {
    const r = await networkingRunner.run({ toolId: 'networking.random_mac_generator', toolSlug: slug, inputs: { count: Number(count), separator: sep } });
    if (r.ok) setMacs((r.outputs as Record<string, unknown>).macs as string[] ?? []);
  }
  async function copy() { try { await navigator.clipboard.writeText(macs.join('\n')); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rmg-c">{t('random_mac_generator.count_label')}</Label><Input id="rmg-c" data-testid="rmg-c" type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="rmg-s">{t('random_mac_generator.separator_label')}</Label>
              <Select value={sep} onValueChange={setSep}><SelectTrigger id="rmg-s" data-testid="rmg-s"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value=":">{':'}</SelectItem><SelectItem value="-">{'-'}</SelectItem><SelectItem value=".">{'.'}</SelectItem><SelectItem value="">{t('random_mac_generator.no_separator')}</SelectItem></SelectContent>
              </Select></div>
          </div>
          <Button onClick={run} size="lg" className="gap-2" data-testid="rmg-run"><RefreshCw className="h-4 w-4" />{t('random_mac_generator.generate_cta')}</Button>
        </CardContent></Card>
      {macs.length > 0 ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <pre className="rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="rmg-out">{macs.join('\n')}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
