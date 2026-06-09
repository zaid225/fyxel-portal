// Random Team Generator (generators.random_team_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play, Users } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface RandomTeamGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function RandomTeamGeneratorPage({ category, tool }: RandomTeamGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; teams: string[][]; ec: string | null; em: string | null; }
const I: S = { status: 'idle', teams: [], ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [names, setNames] = useState('Alice\nBob\nCarol\nDave\nEve\nFrank\nGrace\nHarry');
  const [teamCount, setTeamCount] = useState('2');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.random_team_generator', toolSlug: slug, inputs: { names, team_count: Number(teamCount) } });
    if (r.ok) {
      const o = r.outputs as Record<string, unknown>;
      setState({ status: 'success', teams: Array.isArray(o.teams) ? o.teams as string[][] : [], ec: null, em: null });
    } else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2"><Label htmlFor="rt-names">{t('random_team_generator.names_label')}</Label>
            <Textarea id="rt-names" data-testid="rt-names" rows={8} value={names} onChange={(e) => setNames(e.target.value)} /></div>
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="rt-count">{t('random_team_generator.team_count_label')}</Label>
            <Input id="rt-count" data-testid="rt-count" type="number" min={2} value={teamCount} onChange={(e) => setTeamCount(e.target.value)} /></div>
          <Button onClick={run} disabled={!names || state.status === 'running'} size="lg" className="gap-2" data-testid="rt-run"><Play className="h-4 w-4" />{t('random_team_generator.shuffle_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.teams.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="rt-teams">
              {state.teams.map((team, i) => (
                <div key={i} className="rounded-md border bg-muted/20 p-3">
                  <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4" />{t('random_team_generator.team_n', { n: i + 1 })} <span className="text-xs text-muted-foreground">({team.length})</span></p>
                  <ul className="space-y-0.5 text-sm">{team.map((m, j) => <li key={j}>{m}</li>)}</ul>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}
