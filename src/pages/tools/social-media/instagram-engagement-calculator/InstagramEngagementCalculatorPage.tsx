// Instagram Engagement Calculator (social_media.instagram_engagement_calculator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, TrendingUp } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { socialMediaRunner } from '@/lib/runners/social-media-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface InstagramEngagementCalculatorPageProps { category: PublicCategory; tool: PublicTool; }
export default function InstagramEngagementCalculatorPage({ category, tool }: InstagramEngagementCalculatorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

const TIER_STYLE: Record<string, string> = {
  low: 'bg-red-500/10 text-red-700 border-red-500/30 dark:text-red-300',
  good: 'bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-300',
  high: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-300',
  exceptional: 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-300',
};

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [followers, setFollowers] = useState('10000');
  const [likes, setLikes] = useState('250');
  const [comments, setComments] = useState('18');
  const [saves, setSaves] = useState('12');
  const [shares, setShares] = useState('5');
  const [state, setState] = useState<S>(I);

  async function run() {
    if (!followers || Number(followers) <= 0) return;
    setState({ ...I, status: 'running' });
    const r = await socialMediaRunner.run({
      toolId: 'social_media.instagram_engagement_calculator', toolSlug: slug,
      inputs: { followers: Number(followers), likes: Number(likes), comments: Number(comments), saves: Number(saves), shares: Number(shares) },
    });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }

  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const tier = state.o?.tier as string | undefined;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle className="text-lg">{t('instagram_engagement_calculator.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5"><Label htmlFor="iec-f" className="text-xs">{t('instagram_engagement_calculator.followers_label')}</Label>
              <Input id="iec-f" data-testid="iec-f" type="number" min={1} value={followers} onChange={(e) => setFollowers(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="iec-l" className="text-xs">{t('instagram_engagement_calculator.likes_label')}</Label>
              <Input id="iec-l" data-testid="iec-l" type="number" min={0} value={likes} onChange={(e) => setLikes(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="iec-c" className="text-xs">{t('instagram_engagement_calculator.comments_label')}</Label>
              <Input id="iec-c" data-testid="iec-c" type="number" min={0} value={comments} onChange={(e) => setComments(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="iec-sv" className="text-xs">{t('instagram_engagement_calculator.saves_label')}</Label>
              <Input id="iec-sv" data-testid="iec-sv" type="number" min={0} value={saves} onChange={(e) => setSaves(e.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="iec-sh" className="text-xs">{t('instagram_engagement_calculator.shares_label')}</Label>
              <Input id="iec-sh" data-testid="iec-sh" type="number" min={0} value={shares} onChange={(e) => setShares(e.target.value)} /></div>
          </div>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="iec-run"><Play className="h-4 w-4" />{t('instagram_engagement_calculator.calculate_cta')}</Button>
        </CardContent>
      </Card>

      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}

      <Card>
        <CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {state.o ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md border bg-muted/20 px-4 py-4 text-center">
                  <p className="text-xs uppercase text-muted-foreground">{t('instagram_engagement_calculator.er_label')}</p>
                  <p className="font-mono text-4xl font-semibold tabular-nums" data-testid="iec-er">{String(state.o.engagement_rate_pct)}%</p>
                  {tier ? <Badge className={`mt-2 ${TIER_STYLE[tier] ?? ''}`} variant="outline" data-testid="iec-tier"><TrendingUp className="mr-1 h-3 w-3" />{t(`instagram_engagement_calculator.tier_${tier}`)}</Badge> : null}
                </div>
                <div className="rounded-md border bg-muted/20 px-4 py-4 text-center">
                  <p className="text-xs uppercase text-muted-foreground">{t('instagram_engagement_calculator.full_er_label')}</p>
                  <p className="font-mono text-4xl font-semibold tabular-nums" data-testid="iec-full-er">{String(state.o.full_engagement_rate_pct)}%</p>
                  <p className="mt-2 text-xs text-muted-foreground">{t('instagram_engagement_calculator.full_er_help')}</p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t('instagram_engagement_calculator.benchmark_note')}: {state.o.benchmark as string}</p>
            </>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
