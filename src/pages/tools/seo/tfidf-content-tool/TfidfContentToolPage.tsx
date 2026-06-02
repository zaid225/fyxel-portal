// TF-IDF Content Tool (seo.tfidf_content_tool) — client-side.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Play } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { seoRunner } from '@/lib/runners/seo-runner';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

interface Term { term: string; tf: number; df: number; tfidf: number }
interface Bigram { term: string; count: number }

export interface TfidfContentToolPageProps { category: PublicCategory; tool: PublicTool; }
export default function TfidfContentToolPage({ category, tool }: TfidfContentToolPageProps) {
  return (<ToolPageShell category={category} tool={tool}><Body slug={`/tools/${category.slug}/${tool.slug}`} /></ToolPageShell>);
}

interface S { status: 'idle' | 'running' | 'success' | 'error'; o: Record<string, unknown> | null; ec: string | null; em: string | null; }
const I: S = { status: 'idle', o: null, ec: null, em: null };

function Body({ slug }: { slug: string }) {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('Search engine optimization helps websites rank higher in search results.\n\nGood SEO content uses relevant keywords without keyword stuffing.\n\nTF-IDF analysis identifies terms that are important to a document relative to a corpus, helping writers see if their content covers the right topics.');
  const [topN, setTopN] = useState('25');
  const [state, setState] = useState<S>(I);
  async function run() {
    setState({ ...I, status: 'running' });
    const r = await seoRunner.run({ toolId: 'seo.tfidf_content_tool', toolSlug: slug, inputs: { text, top_n: Number(topN) } });
    if (r.ok) setState({ status: 'success', o: r.outputs as Record<string, unknown>, ec: null, em: null });
    else setState({ ...I, status: 'error', ec: r.errorCode, em: r.errorMessage });
  }
  const errorBlurb = state.ec === 'VALIDATION_FAILED' ? t('shell.error_validation') : t('shell.error_unknown');
  const terms = state.o?.top_terms as Term[] | undefined;
  const bigrams = state.o?.top_bigrams as Bigram[] | undefined;
  return (
    <div className="space-y-6">
      <Card><CardHeader><CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="tfidf-text">{t('tfidf_content_tool.text_label')}</Label>
            <Textarea id="tfidf-text" data-testid="tfidf-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} />
            <p className="text-xs text-muted-foreground">{t('tfidf_content_tool.text_help')}</p>
          </div>
          <div className="space-y-2 sm:w-1/4">
            <Label htmlFor="tfidf-n">{t('tfidf_content_tool.top_n_label')}</Label>
            <Input id="tfidf-n" data-testid="tfidf-n" type="number" min={5} max={100} value={topN} onChange={(e) => setTopN(e.target.value)} />
          </div>
          <Button onClick={run} disabled={!text.trim() || state.status === 'running'} size="lg" className="gap-2" data-testid="tfidf-run"><Play className="h-4 w-4" />{t('tfidf_content_tool.analyze_cta')}</Button>
        </CardContent></Card>
      {state.status === 'error' ? <Alert variant="destructive"><AlertTitle>{errorBlurb}</AlertTitle>{state.em ? <AlertDescription>{state.em}</AlertDescription> : null}</Alert> : null}
      {state.o ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Card><CardHeader><CardTitle className="text-lg">{t('tfidf_content_tool.terms_heading')}</CardTitle></CardHeader>
            <CardContent>
              <p className="mb-3 text-xs text-muted-foreground">{t('tfidf_content_tool.stats', { tokens: state.o.total_tokens, unique: state.o.unique_terms, docs: state.o.document_count })}</p>
              <table className="w-full text-sm" data-testid="tfidf-terms">
                <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Term</th><th>TF</th><th>DF</th><th>TF·IDF</th></tr></thead>
                <tbody>
                  {(terms ?? []).map((t) => (
                    <tr key={t.term} className="border-t font-mono">
                      <td className="py-1">{t.term}</td>
                      <td className="text-center">{t.tf}</td>
                      <td className="text-center">{t.df}</td>
                      <td className="text-right tabular-nums">{t.tfidf}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent></Card>
          <Card><CardHeader><CardTitle className="text-lg">{t('tfidf_content_tool.bigrams_heading')}</CardTitle></CardHeader>
            <CardContent>
              <ul className="space-y-1 text-sm" data-testid="tfidf-bigrams">
                {(bigrams ?? []).map((b) => (
                  <li key={b.term} className="flex justify-between border-b py-1 font-mono last:border-0">
                    <span>{b.term}</span>
                    <span className="text-muted-foreground">×{b.count}</span>
                  </li>
                ))}
              </ul>
            </CardContent></Card>
        </div>
      ) : null}
    </div>
  );
}
