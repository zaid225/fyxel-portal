// JSON → XLSX (file_conversion.json_to_xlsx).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { fileConversionRunner } from '@/lib/runners/file-conversion-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const DEFAULT = `[
  {"id":1,"name":"Alice","email":"a@example.com","plan":"pro"},
  {"id":2,"name":"Bob","email":"b@example.com","plan":"free"},
  {"id":3,"name":"Carol","email":"c@example.com","plan":"pro"}
]`;

export interface JsonToXlsxPageProps { category: PublicCategory; tool: PublicTool; }
export default function JsonToXlsxPage({ category, tool }: JsonToXlsxPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; dataUrl: string; rowCount: number | null; bytes: number | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', dataUrl: '', rowCount: null, bytes: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [json, setJson] = useState(DEFAULT);
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!json.trim()) return;
    setState({ ...I, status: 'running' });
    const r = await fileConversionRunner.run({ toolId: 'file_conversion.json_to_xlsx', toolSlug: slug, inputs: { json } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', dataUrl: String(o.data_url ?? ''), rowCount: typeof o.row_count === 'number' ? o.row_count : null, bytes: typeof o.byte_size === 'number' ? o.byte_size : null, ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="jtx-json">{t('json_to_xlsx.json_label')}</Label>
            <Textarea id="jtx-json" data-testid="jtx-json" rows={12} value={json} onChange={(e) => setJson(e.target.value)} className="resize-y font-mono text-sm" spellCheck={false} />
            <p className="text-xs text-muted-foreground">{t('json_to_xlsx.json_help')}</p>
          </div>
          <Button onClick={run} disabled={!json.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="jtx-run">
            <Play className="h-4 w-4" />{state.status === 'running' ? t('shell.running_cta') : t('shell.run_cta')}
          </Button>
        </CardContent>
      </Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_validation')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.status === 'success' && state.dataUrl ? (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Button asChild variant="outline" size="sm" className="gap-2" data-testid="jtx-download">
              <a href={state.dataUrl} download="data.xlsx"><Download className="h-4 w-4" />{t('json_to_xlsx.download_cta')}</a>
            </Button>
            <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
              {state.rowCount !== null ? <span data-testid="jtx-rows">{t('json_to_xlsx.row_count', { n: state.rowCount })}</span> : null}
              {state.bytes !== null ? <span data-testid="jtx-bytes">{t('json_to_xlsx.byte_count', { n: Math.round(state.bytes / 1024) })}</span> : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
