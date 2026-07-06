// URL Validator (Bulk) (networking.url_validator_bulk).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Check, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { networkingRunner } from '@/lib/runners/networking-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Row { input: string; valid: boolean; protocol?: string; host?: string; is_https?: boolean; reason?: string }

export interface UrlValidatorBulkPageProps { category: PublicCategory; tool: PublicTool; }
export default function UrlValidatorBulkPage({ category, tool }: UrlValidatorBulkPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}
function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [urls, setUrls] = useState('https://app.fyxel.com\nhttp://example.com\nnot-a-url\nftp://files.example.com');
  const [results, setResults] = useState<Row[]>([]);
  const [counts, setCounts] = useState({ valid: 0, invalid: 0, https: 0 });
  async function run() {
    const r = await networkingRunner.run({ toolId: 'networking.url_validator_bulk', toolSlug: slug, inputs: { urls } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setResults(Array.isArray(o.results) ? o.results as Row[] : []);
      setCounts({ valid: Number(o.valid_count) || 0, invalid: Number(o.invalid_count) || 0, https: Number(o.https_count) || 0 });
    }
  }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <Label htmlFor="uvb-urls">{t('url_validator_bulk.urls_label')}</Label>
          <Textarea id="uvb-urls" data-testid="uvb-urls" rows={10} value={urls} onChange={(e) => setUrls(e.target.value)} className="font-mono text-sm" />
          <Button onClick={run} size="lg" className="gap-2" data-testid="uvb-run"><Play className="h-4 w-4" />{t('shell.run_cta')}</Button>
        </CardContent></Card>
      {results.length > 0 ? (
        <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground" data-testid="uvb-summary">{t('url_validator_bulk.summary', { valid: counts.valid, invalid: counts.invalid, https: counts.https })}</p>
            <ul className="space-y-1 max-h-96 overflow-auto rounded-md border bg-muted/20 p-3" data-testid="uvb-results">
              {results.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-sm font-mono">
                  {r.valid ? <Check className="h-4 w-4 text-emerald-600 shrink-0" /> : <X className="h-4 w-4 text-destructive shrink-0" />}
                  <span className="truncate">{r.input}</span>
                  {r.valid && r.host ? <span className="ml-auto text-xs text-muted-foreground">{r.protocol}://{r.host}</span> : null}
                </li>
              ))}
            </ul>
          </CardContent></Card>
      ) : null}
    </div>
  );
}
