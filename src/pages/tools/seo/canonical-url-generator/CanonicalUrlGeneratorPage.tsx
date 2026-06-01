// Canonical URL Generator page (seo.canonical_url_generator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface CanonicalUrlGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function CanonicalUrlGeneratorPage({ category, tool }: CanonicalUrlGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  canonical: string | null;
  linkTag: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', canonical: null, linkTag: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [url, setUrl] = useState('https://WWW.Example.com/Path/?utm_source=x&b=2&a=1#frag');
  const [stripSlash, setStripSlash] = useState(true);
  const [stripWww, setStripWww] = useState(false);
  const [forceHttps, setForceHttps] = useState(true);
  const [lowercaseHost, setLowercaseHost] = useState(true);
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const result = await seoRunner.run({
      toolId: 'seo.canonical_url_generator',
      toolSlug: toolFullSlug,
      inputs: { url, strip_trailing_slash: stripSlash, strip_www: stripWww, force_https: forceHttps, lowercase_host: lowercaseHost },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({
        status: 'success',
        canonical: typeof o.canonical === 'string' ? o.canonical : null,
        linkTag: typeof o.link_tag === 'string' ? o.link_tag : null,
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
          <div className="space-y-2">
            <Label htmlFor="cug-url">{t('canonical_url_generator.url_label')}</Label>
            <Input id="cug-url" data-testid="cug-url" type="url" value={url}
              onChange={(e) => setUrl(e.target.value)} className="font-mono" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-2">
              <Checkbox id="cug-slash" data-testid="cug-slash" checked={stripSlash} onCheckedChange={(v) => setStripSlash(v === true)} />
              <Label htmlFor="cug-slash">{t('canonical_url_generator.strip_slash_label')}</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="cug-www" data-testid="cug-www" checked={stripWww} onCheckedChange={(v) => setStripWww(v === true)} />
              <Label htmlFor="cug-www">{t('canonical_url_generator.strip_www_label')}</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="cug-https" data-testid="cug-https" checked={forceHttps} onCheckedChange={(v) => setForceHttps(v === true)} />
              <Label htmlFor="cug-https">{t('canonical_url_generator.force_https_label')}</Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox id="cug-lower" data-testid="cug-lower" checked={lowercaseHost} onCheckedChange={(v) => setLowercaseHost(v === true)} />
              <Label htmlFor="cug-lower">{t('canonical_url_generator.lowercase_host_label')}</Label>
            </div>
          </div>
          <div>
            <Button data-testid="cug-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="cug-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.canonical ? (
            <>
              <div className="rounded-md border bg-muted/30 p-4">
                <div className="text-xs text-muted-foreground mb-1">{t('canonical_url_generator.canonical_chip')}</div>
                <div className="font-mono text-sm break-all" data-testid="cug-canonical">{state.canonical}</div>
              </div>
              <div className="rounded-md border bg-muted/20 p-4">
                <div className="text-xs text-muted-foreground mb-1">{t('canonical_url_generator.link_tag_chip')}</div>
                <pre data-testid="cug-link-tag" className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs">{state.linkTag}</pre>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => copy(state.canonical)} data-testid="cug-copy-url" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('canonical_url_generator.copy_url_cta')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => copy(state.linkTag)} data-testid="cug-copy-tag" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('canonical_url_generator.copy_tag_cta')}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="cug-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
