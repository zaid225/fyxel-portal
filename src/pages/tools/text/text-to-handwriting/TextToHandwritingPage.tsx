// Text to Handwriting (text.text_to_handwriting).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { ColorInput } from '@/components/tools/ColorInput';
import { textRunner } from '@/lib/runners/text-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const FONTS = ['Caveat', 'Homemade Apple', 'Dancing Script', 'Brush Script MT', 'Comic Sans MS'];

export interface TextToHandwritingPageProps { category: PublicCategory; tool: PublicTool; }
export default function TextToHandwritingPage({ category, tool }: TextToHandwritingPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Dear friend,\n\nThis text was rendered as handwriting on a canvas. No fonts uploaded, no server. Just the browser.\n\nYours,\nFyxel');
  const [font, setFont] = useState('Caveat');
  const [size, setSize] = useState('32');
  const [ink, setInk] = useState('#1e3a8a');
  const [paper, setPaper] = useState('#fefce8');
  const [out, setOut] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  async function run() {
    if (running) return;
    setErr(null);
    setRunning(true);
    try {
      // Clamp client-side too — the Input's min/max only affects the native
      // spinner, not typed values (the runner clamps as well, belt+suspenders).
      const clampedSize = Math.max(12, Math.min(96, Number(size) || 32));
      const r = await textRunner.run({ toolId: 'text.text_to_handwriting', toolSlug: slug, inputs: { text, font, size: clampedSize, ink, paper } });
      if (r.ok) setOut(String((r.outputs as Record<string, unknown>).png_data_url ?? '')); else { setOut(''); setErr(r.errorMessage); }
    } finally {
      setRunning(false);
    }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="tth-text">{t('text_to_handwriting.text_label')}</Label>
          <Textarea id="tth-text" data-testid="tth-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1.5"><Label htmlFor="tth-font" className="text-xs">{t('text_to_handwriting.font_label')}</Label>
              <Select value={font} onValueChange={setFont}>
                <SelectTrigger id="tth-font" data-testid="tth-font"><SelectValue /></SelectTrigger>
                <SelectContent>{FONTS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label htmlFor="tth-size" className="text-xs">{t('text_to_handwriting.size_label')}</Label><Input id="tth-size" data-testid="tth-size" type="number" min={12} max={96} value={size} onChange={(e) => setSize(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="tth-ink" className="text-xs">{t('text_to_handwriting.ink_label')}</Label><ColorInput id="tth-ink" value={ink} onChange={setInk} data-testid="tth-ink" /></div>
            <div className="space-y-1.5"><Label htmlFor="tth-paper" className="text-xs">{t('text_to_handwriting.paper_label')}</Label><ColorInput id="tth-paper" value={paper} onChange={setPaper} data-testid="tth-paper" /></div>
          </div>
          <Button onClick={run} disabled={!text.trim() || running} size="lg" className="gap-2" data-testid="tth-run"><Play className="h-4 w-4" />{running ? t('shell.running_cta') : t('shell.run_cta')}</Button>
        </CardContent></Card>
      {err ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle><AlertDescription>{err}</AlertDescription></Alert> : null}
      {out ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <img src={out} alt={t('text_to_handwriting.output_alt', { defaultValue: 'Your text rendered as handwriting' })} className="mx-auto rounded-md border max-w-full" data-testid="tth-image" />
            <Button asChild variant="outline" size="sm" className="gap-2" data-testid="tth-download"><a href={out} download="handwriting.png"><Download className="h-4 w-4" />{t('text_to_handwriting.download_cta')}</a></Button>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
