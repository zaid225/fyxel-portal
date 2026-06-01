// Schema Markup Generator page (seo.schema_markup_generator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const TYPES = ['WebSite', 'Article', 'Product', 'Organization', 'Person', 'Event', 'Recipe', 'LocalBusiness', 'FAQPage', 'BreadcrumbList'] as const;
type SchemaType = (typeof TYPES)[number];

const TEMPLATES: Record<SchemaType, string> = {
  WebSite: JSON.stringify({ name: 'My Site', url: 'https://example.com', potentialAction: { '@type': 'SearchAction', target: 'https://example.com/search?q={search_term_string}', 'query-input': 'required name=search_term_string' } }, null, 2),
  Article: JSON.stringify({ headline: 'My Article', author: { '@type': 'Person', name: 'Alice' }, datePublished: '2026-05-31', image: 'https://example.com/img.jpg' }, null, 2),
  Product: JSON.stringify({ name: 'My Product', image: 'https://example.com/p.jpg', description: '...', sku: 'SKU-1', brand: { '@type': 'Brand', name: 'Nexvert' }, offers: { '@type': 'Offer', price: '29.00', priceCurrency: 'USD' } }, null, 2),
  Organization: JSON.stringify({ name: 'Nexvert', url: 'https://nexvert.dev', logo: 'https://nexvert.dev/logo.png' }, null, 2),
  Person: JSON.stringify({ name: 'Alice', jobTitle: 'Engineer', url: 'https://alice.example' }, null, 2),
  Event: JSON.stringify({ name: 'My Event', startDate: '2026-06-01T18:00', location: { '@type': 'Place', name: 'Online' } }, null, 2),
  Recipe: JSON.stringify({ name: 'Pancakes', recipeIngredient: ['200g flour', '2 eggs'], recipeInstructions: 'Mix and cook.' }, null, 2),
  LocalBusiness: JSON.stringify({ name: 'My Cafe', address: { '@type': 'PostalAddress', streetAddress: '1 Main St', addressLocality: 'City' } }, null, 2),
  FAQPage: JSON.stringify({ mainEntity: [{ '@type': 'Question', name: 'What?', acceptedAnswer: { '@type': 'Answer', text: 'Yes.' } }] }, null, 2),
  BreadcrumbList: JSON.stringify({ itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://example.com' }] }, null, 2),
};

export interface SchemaMarkupGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function SchemaMarkupGeneratorPage({ category, tool }: SchemaMarkupGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  jsonLd: string | null;
  html: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', jsonLd: null, html: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [type, setType] = useState<SchemaType>('WebSite');
  const [fieldsJson, setFieldsJson] = useState(TEMPLATES.WebSite);
  const [parseError, setParseError] = useState<string | null>(null);
  const [state, setState] = useState<RunState>(INITIAL);

  function handleTypeChange(v: string) {
    const newType = v as SchemaType;
    setType(newType);
    setFieldsJson(TEMPLATES[newType] ?? '{}');
  }
  async function handleRun() {
    setParseError(null);
    let fields: unknown;
    try { fields = JSON.parse(fieldsJson); }
    catch (e) { setParseError(e instanceof Error ? e.message : 'Invalid JSON'); return; }
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.schema_markup_generator',
      toolSlug: toolFullSlug,
      inputs: { type, fields },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        jsonLd: typeof o.json_ld === 'string' ? o.json_ld : null,
        html: typeof o.html === 'string' ? o.html : null,
        errorCode: null, errorMessage: null, durationMs: result.durationMs,
      });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function copy(s: string | null) {
    if (!s) return;
    try { await navigator.clipboard.writeText(s); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/2">
            <Label htmlFor="smg-type">{t('schema_markup_generator.type_label')}</Label>
            <Select value={type} onValueChange={handleTypeChange}>
              <SelectTrigger id="smg-type" data-testid="smg-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPES.map((tt) => <SelectItem key={tt} value={tt}>{tt}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="smg-fields">{t('schema_markup_generator.fields_label')}</Label>
            <Textarea id="smg-fields" data-testid="smg-fields" rows={10} value={fieldsJson}
              onChange={(e) => setFieldsJson(e.target.value)} spellCheck={false} className="resize-y font-mono text-xs" />
            {parseError ? <p className="text-xs text-destructive" data-testid="smg-parse-error">{parseError}</p> : null}
          </div>
          <div>
            <Button data-testid="smg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="smg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      {state.status === 'success' && state.html && state.jsonLd ? (
        <>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('schema_markup_generator.html_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="smg-html" className="max-h-72 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.html}</pre>
              <Button variant="outline" size="sm" onClick={() => copy(state.html)} data-testid="smg-copy-html" className="gap-2">
                <Copy className="h-4 w-4" aria-hidden="true" />{t('schema_markup_generator.copy_html_cta')}
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-lg">{t('schema_markup_generator.json_heading')}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <pre data-testid="smg-json" className="max-h-72 overflow-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-xs font-mono">{state.jsonLd}</pre>
              <Button variant="outline" size="sm" onClick={() => copy(state.jsonLd)} data-testid="smg-copy-json" className="gap-2">
                <Copy className="h-4 w-4" aria-hidden="true" />{t('schema_markup_generator.copy_json_cta')}
              </Button>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground" data-testid="smg-placeholder">{t('shell.output_placeholder')}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
