// CSS Preprocessor Converter (css.preprocessor_converter).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Copy, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cssRunner } from '@/lib/runners/css-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FORMATS = ['scss', 'sass', 'less'];

export interface PreprocessorConverterPageProps { category: PublicCategory; tool: PublicTool; }
export default function PreprocessorConverterPage({ category, tool }: PreprocessorConverterPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [input, setInput] = useState('$primary: #3b82f6;\n.btn {\n  background: $primary;\n  &:hover { opacity: 0.8; }\n}');
  const [from, setFrom] = useState('scss');
  const [to, setTo] = useState('less');
  const [output, setOutput] = useState('');
  const [err, setErr] = useState<string | null>(null);
  async function run() {
    setErr(null);
    const r = await cssRunner.run({ toolId: 'css.preprocessor_converter', toolSlug: slug, inputs: { input, from, to } });
    if (r.ok) setOutput(String((r.outputs as Record<string, unknown>).output ?? '')); else { setOutput(''); setErr(r.errorMessage); }
  }
  async function copy() { try { await navigator.clipboard.writeText(output); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Label htmlFor="pc-from">{t('preprocessor_converter.from_label')}</Label>
              <Select value={from} onValueChange={setFrom}>
                <SelectTrigger id="pc-from" data-testid="pc-from"><SelectValue /></SelectTrigger>
                <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <ArrowRight className="mt-6 h-4 w-4 text-muted-foreground" />
            <div className="flex-1">
              <Label htmlFor="pc-to">{t('preprocessor_converter.to_label')}</Label>
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger id="pc-to" data-testid="pc-to"><SelectValue /></SelectTrigger>
                <SelectContent>{FORMATS.map((f) => <SelectItem key={f} value={f}>{f.toUpperCase()}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Label htmlFor="pc-in">{t('preprocessor_converter.input_label')}</Label>
          <Textarea id="pc-in" data-testid="pc-in" rows={10} value={input} onChange={(e) => setInput(e.target.value)} className="font-mono text-sm" />
          <Button onClick={run} disabled={!input.trim()} size="lg" className="gap-2" data-testid="pc-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {output ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/20 p-3 font-mono text-sm" data-testid="pc-out">{output}</pre>
            <Button variant="outline" size="sm" onClick={copy} className="gap-2"><Copy className="h-4 w-4" />{t('shell.copy_output')}</Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
