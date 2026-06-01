// Robots.txt Generator page (seo.robots_txt_generator).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Play, Plus, X } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Rule { user_agent: string; disallow: string; allow: string; crawl_delay: string; }

export interface RobotsTxtGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RobotsTxtGeneratorPage({ category, tool }: RobotsTxtGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

interface BodyProps { toolFullSlug: string; }
interface RunState {
  status: 'idle' | 'running' | 'success' | 'error';
  robots: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  durationMs: number | null;
}
const INITIAL: RunState = { status: 'idle', robots: null, errorCode: null, errorMessage: null, durationMs: null };

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');
  const [rules, setRules] = useState<Rule[]>([
    { user_agent: '*', disallow: '/admin/\n/api/internal/', allow: '/', crawl_delay: '' },
  ]);
  const [sitemap, setSitemap] = useState('https://example.com/sitemap.xml');
  const [state, setState] = useState<RunState>(INITIAL);

  async function handleRun() {
    setState({ ...INITIAL, status: 'running' });
    const compiledRules = rules.map((r) => {
      const obj: Record<string, unknown> = { user_agent: r.user_agent || '*' };
      const dl = r.disallow.split('\n').map((s) => s.trim()).filter(Boolean);
      const al = r.allow.split('\n').map((s) => s.trim()).filter(Boolean);
      if (dl.length) obj.disallow = dl;
      if (al.length) obj.allow = al;
      if (r.crawl_delay) {
        const n = Number(r.crawl_delay);
        if (Number.isFinite(n)) obj.crawl_delay = n;
      }
      return obj;
    });
    const result = await seoRunner.run({
      toolId: 'seo.robots_txt_generator',
      toolSlug: toolFullSlug,
      inputs: { rules: compiledRules, sitemap },
    });
    if (result.ok) {
      const o = result.outputs as Record<string, unknown>;
      setState({ status: 'success', robots: typeof o.robots_txt === 'string' ? o.robots_txt : null, errorCode: null, errorMessage: null, durationMs: result.durationMs });
    } else {
      setState({ ...INITIAL, status: 'error', errorCode: result.errorCode, errorMessage: result.errorMessage, durationMs: result.durationMs });
    }
  }
  async function handleCopy() {
    if (!state.robots) return;
    try { await navigator.clipboard.writeText(state.robots); toast.success(t('shell.copied')); }
    catch { toast.error(t('shell.copy_failed')); }
  }
  function updateRule(i: number, k: keyof Rule, v: string) {
    setRules(rules.map((r, idx) => idx === i ? { ...r, [k]: v } : r));
  }
  function addRule() { setRules([...rules, { user_agent: '', disallow: '', allow: '', crawl_delay: '' }]); }
  function removeRule(i: number) { setRules(rules.filter((_, idx) => idx !== i)); }
  const isRunning = state.status === 'running';
  const errorBlurb = state.errorCode === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {rules.map((r, i) => (
            <div key={i} className="rounded-md border p-3 space-y-2" data-testid={`rtg-rule-${i}`}>
              <div className="flex items-center justify-between">
                <div className="font-medium text-sm">{t('robots_txt_generator.rule_header', { n: i + 1 })}</div>
                <Button variant="ghost" size="sm" onClick={() => removeRule(i)} aria-label={`remove rule ${i + 1}`}>
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">{t('robots_txt_generator.user_agent_label')}</Label>
                  <Input type="text" value={r.user_agent} onChange={(e) => updateRule(i, 'user_agent', e.target.value)} className="font-mono" data-testid={`rtg-rule-${i}-ua`} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t('robots_txt_generator.crawl_delay_label')}</Label>
                  <Input type="number" value={r.crawl_delay} onChange={(e) => updateRule(i, 'crawl_delay', e.target.value)} placeholder="optional" data-testid={`rtg-rule-${i}-delay`} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">{t('robots_txt_generator.disallow_label')}</Label>
                  <Textarea rows={2} value={r.disallow} onChange={(e) => updateRule(i, 'disallow', e.target.value)} className="font-mono text-xs" data-testid={`rtg-rule-${i}-disallow`} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">{t('robots_txt_generator.allow_label')}</Label>
                  <Textarea rows={2} value={r.allow} onChange={(e) => updateRule(i, 'allow', e.target.value)} className="font-mono text-xs" data-testid={`rtg-rule-${i}-allow`} />
                </div>
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={addRule} className="gap-1" data-testid="rtg-add-rule">
            <Plus className="h-4 w-4" aria-hidden="true" />{t('robots_txt_generator.add_rule_cta')}
          </Button>
          <div className="space-y-2">
            <Label htmlFor="rtg-sitemap">{t('robots_txt_generator.sitemap_label')}</Label>
            <Input id="rtg-sitemap" data-testid="rtg-sitemap" type="url" value={sitemap}
              onChange={(e) => setSitemap(e.target.value)} className="font-mono" />
          </div>
          <div>
            <Button data-testid="rtg-run" size="lg" onClick={handleRun} disabled={isRunning} className="gap-2">
              <Play className="h-4 w-4" aria-hidden="true" />{isRunning ? t('shell.running_cta') : t('shell.run_cta')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {state.status === 'error' ? (
        <Alert variant="destructive" data-testid="rtg-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {state.errorMessage ? <AlertDescription className="break-words">{state.errorMessage}</AlertDescription> : null}
        </Alert>
      ) : null}
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {state.status === 'success' && state.robots ? (
            <>
              <pre data-testid="rtg-output" className="overflow-x-auto whitespace-pre rounded-md border bg-muted/30 p-3 text-sm font-mono">{state.robots}</pre>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Button variant="outline" size="sm" onClick={handleCopy} data-testid="rtg-copy" className="gap-2">
                  <Copy className="h-4 w-4" aria-hidden="true" />{t('shell.copy_output')}
                </Button>
                {state.durationMs !== null ? <span className="text-xs text-muted-foreground" data-testid="rtg-duration">{t('shell.duration_ms', { ms: Math.round(state.durationMs) })}</span> : null}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="rtg-placeholder">{t('shell.output_placeholder')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
