// Fake Person Generator (generators.fake_person_generator).
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { randomDataRunner } from '@/lib/runners/random-data';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

export interface FakePersonGeneratorPageProps { category: PublicCategory; tool: PublicTool; }
export default function FakePersonGeneratorPage({ category, tool }: FakePersonGeneratorPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; person: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', person: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [gender, setGender] = useState('any');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await randomDataRunner.run({ toolId: 'generators.fake_person_generator', toolSlug: slug, inputs: { gender } });
    if (r.ok) setState({ status: 'success', person: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  async function copy(v: string) { try { await navigator.clipboard.writeText(v); toast.success(t('shell.copied')); } catch { toast.error(t('shell.copy_failed')); } }
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 sm:w-1/3"><Label htmlFor="fp-g">{t('fake_person_generator.gender_label')}</Label>
            <Select value={gender} onValueChange={setGender}>
              <SelectTrigger id="fp-g" data-testid="fp-g"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="any">{t('fake_person_generator.gender_any')}</SelectItem>
                <SelectItem value="female">{t('fake_person_generator.gender_female')}</SelectItem>
                <SelectItem value="male">{t('fake_person_generator.gender_male')}</SelectItem>
              </SelectContent>
            </Select></div>
          <Alert><AlertTitle className="text-sm">{t('fake_person_generator.disclaimer_title')}</AlertTitle><AlertDescription className="text-xs">{t('fake_person_generator.disclaimer_body')}</AlertDescription></Alert>
          <Button onClick={run} disabled={state.status === 'running'} size="lg" className="gap-2" data-testid="fp-run"><RefreshCw className="h-4 w-4" />{t('fake_person_generator.generate_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{t('shell.error_unknown')}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle></CardHeader>
        <CardContent>
          {state.person ? (
            <dl className="space-y-2" data-testid="fp-out">
              <PersonRow label={t('fake_person_generator.name_label')} value={state.person.name as string} onCopy={copy} />
              <PersonRow label={t('fake_person_generator.email_label')} value={state.person.email as string} onCopy={copy} />
              <PersonRow label={t('fake_person_generator.phone_label')} value={state.person.phone as string} onCopy={copy} />
              <PersonRow label={t('fake_person_generator.dob_label')} value={`${state.person.dob} (${state.person.age_years} years)`} onCopy={copy} />
            </dl>
          ) : <p className="text-sm text-muted-foreground">{t('shell.output_placeholder')}</p>}
        </CardContent></Card>
    </div>
  );
}

function PersonRow({ label, value, onCopy }: { label: string; value: string; onCopy: (v: string) => void }) {
  const { t } = useTranslation('tools');
  return (
    <div className="flex items-center gap-3 border-b pb-2 last:border-0">
      <dt className="w-24 shrink-0 text-xs uppercase text-muted-foreground">{label}</dt>
      <dd className="flex-1 font-mono text-sm">{value}</dd>
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" aria-label={t('shell.copy_output')} onClick={() => onCopy(value)}><Copy className="h-3.5 w-3.5" aria-hidden="true" /></Button>
    </div>
  );
}
