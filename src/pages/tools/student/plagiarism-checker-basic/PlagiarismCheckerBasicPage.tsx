// Plagiarism Checker (basic) — student.plagiarism_checker_basic.
//
// Compares two text blocks for similarity using a combination of:
//   1. Jaccard similarity over n-gram shingles (default 4-grams) → overall %
//   2. Longest matching shared phrases (3+ consecutive words) → highlighted spans
//   3. Token-level word overlap (case-insensitive, stop-words stripped) → secondary %
//
// All math runs in the browser. NO internet search, NO third-party
// plagiarism database — this is a SELF-CHECK tool that compares text A
// against text B that the user already has. For comparing against the
// public web you need a server-side proxy (separate epic).

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, ShieldCheck, FileSearch } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { cn } from '@/lib/utils';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did',
  'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her', 'us', 'them',
  'this', 'that', 'these', 'those', 'as', 'so', 'if', 'than', 'then',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

function makeShingles(tokens: string[], n: number): Set<string> {
  const out = new Set<string>();
  if (tokens.length < n) return out;
  for (let i = 0; i <= tokens.length - n; i += 1) {
    out.add(tokens.slice(i, i + n).join(' '));
  }
  return out;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

function wordOverlap(a: string[], b: string[]): number {
  const setA = new Set(a.filter((w) => !STOP_WORDS.has(w)));
  const setB = new Set(b.filter((w) => !STOP_WORDS.has(w)));
  if (setA.size === 0 && setB.size === 0) return 0;
  let inter = 0;
  for (const x of setA) if (setB.has(x)) inter += 1;
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

// Find longest matching phrases (≥ minLen consecutive tokens) that appear
// in both texts. Greedy left-to-right scan; returns deduped phrase list
// sorted by length DESC, capped at 50.
function findSharedPhrases(aTokens: string[], bTokens: string[], minLen: number): string[] {
  const out = new Set<string>();
  const bSet = makeShingles(bTokens, minLen);
  for (let i = 0; i <= aTokens.length - minLen; i += 1) {
    let len = minLen;
    while (i + len <= aTokens.length) {
      const phrase = aTokens.slice(i, i + len).join(' ');
      const shingle = aTokens.slice(i, Math.min(i + minLen, aTokens.length)).join(' ');
      if (!bSet.has(shingle)) break;
      out.add(phrase);
      len += 1;
    }
  }
  return [...out]
    .sort((x, y) => y.split(' ').length - x.split(' ').length || x.localeCompare(y))
    .slice(0, 50);
}

function verdictFor(pct: number): { labelKey: string; defaultLabel: string; cls: string; icon: typeof ShieldAlert } {
  if (pct >= 60) return { labelKey: 'plagiarism.verdict_high', defaultLabel: 'High similarity — significant overlap', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300 bg-rose-500/5', icon: ShieldAlert };
  if (pct >= 30) return { labelKey: 'plagiarism.verdict_moderate', defaultLabel: 'Moderate similarity — review highlighted phrases', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/5', icon: ShieldAlert };
  if (pct >= 10) return { labelKey: 'plagiarism.verdict_low', defaultLabel: 'Low similarity — minor overlap', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300 bg-blue-500/5', icon: ShieldCheck };
  return { labelKey: 'plagiarism.verdict_minimal', defaultLabel: 'Minimal similarity — texts appear distinct', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300 bg-emerald-500/5', icon: ShieldCheck };
}

export interface PlagiarismCheckerBasicPageProps { category: PublicCategory; tool: PublicTool; }
export default function PlagiarismCheckerBasicPage({ category, tool }: PlagiarismCheckerBasicPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [textA, setTextA] = useState('');
  const [textB, setTextB] = useState('');
  const [shingleSize, setShingleSize] = useState('4');

  const result = useMemo(() => {
    const aRaw = textA.trim();
    const bRaw = textB.trim();
    if (aRaw.length === 0 || bRaw.length === 0) return null;
    const n = Math.max(2, Math.min(8, Number(shingleSize) || 4));
    const aTok = tokenize(aRaw);
    const bTok = tokenize(bRaw);
    if (aTok.length === 0 || bTok.length === 0) return null;
    const aShingles = makeShingles(aTok, n);
    const bShingles = makeShingles(bTok, n);
    const shingleSim = jaccardSimilarity(aShingles, bShingles);
    const wordSim = wordOverlap(aTok, bTok);
    const sharedPhrases = findSharedPhrases(aTok, bTok, Math.min(3, n));
    const overallPct = shingleSim * 100;
    const wordPct = wordSim * 100;
    return {
      overallPct,
      wordPct,
      shingleSim,
      wordSim,
      sharedPhrases,
      aTokens: aTok.length,
      bTokens: bTok.length,
      shingleSize: n,
    };
  }, [textA, textB, shingleSize]);

  const verdict = result ? verdictFor(result.overallPct) : null;
  const Icon = verdict?.icon ?? FileSearch;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <FileSearch className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('plagiarism_checker_basic.input_heading', { defaultValue: 'Compare two text blocks' })}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="plag-a">{t('plagiarism_checker_basic.text_a_label', { defaultValue: 'Text A (your draft)' })}</Label>
              <Textarea
                id="plag-a"
                data-testid="plag-text-a"
                rows={10}
                value={textA}
                onChange={(e) => setTextA(e.target.value)}
                placeholder={t('plagiarism_checker_basic.text_a_placeholder', { defaultValue: 'Paste your essay here…' })}
                className="resize-y font-sans text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plag-b">{t('plagiarism_checker_basic.text_b_label', { defaultValue: 'Text B (source / reference)' })}</Label>
              <Textarea
                id="plag-b"
                data-testid="plag-text-b"
                rows={10}
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                placeholder={t('plagiarism_checker_basic.text_b_placeholder', { defaultValue: 'Paste the source text to compare against…' })}
                className="resize-y font-sans text-sm"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="plag-shingle" className="text-xs whitespace-nowrap">
              {t('plagiarism_checker_basic.shingle_label', { defaultValue: 'Phrase length (n-gram, 2–8)' })}
            </Label>
            <Input
              id="plag-shingle"
              data-testid="plag-shingle"
              type="number"
              min={2}
              max={8}
              value={shingleSize}
              onChange={(e) => setShingleSize(e.target.value)}
              className="w-20"
            />
          </div>
        </CardContent>
      </Card>

      <Card data-testid="plag-result-card">
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading', { defaultValue: 'Result' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {result && verdict ? (
            <>
              <div
                className={cn('flex items-start gap-3 rounded-md border p-4', verdict.cls)}
                data-testid="plag-verdict"
                data-overall-pct={result.overallPct.toFixed(1)}
              >
                <Icon className="h-6 w-6 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1">
                  <div className="text-3xl font-bold font-mono tabular-nums" data-testid="plag-overall-pct">
                    {result.overallPct.toFixed(1)}%
                  </div>
                  <div className="text-sm font-medium mt-1">
                    {t(verdict.labelKey, { defaultValue: verdict.defaultLabel })}
                  </div>
                  <div className="text-xs mt-1.5 text-muted-foreground">
                    {t('plagiarism_checker_basic.formula_hint', {
                      defaultValue: 'Jaccard similarity over {n}-grams from {aTokens} ↔ {bTokens} tokens',
                      n: result.shingleSize,
                      aTokens: result.aTokens,
                      bTokens: result.bTokens,
                    })}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border p-3" data-testid="plag-shingle-pct">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('plagiarism_checker_basic.shingle_pct', { defaultValue: 'Phrase overlap' })}
                  </div>
                  <div className="text-xl font-bold font-mono">{result.overallPct.toFixed(1)}%</div>
                </div>
                <div className="rounded-md border p-3" data-testid="plag-word-pct">
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t('plagiarism_checker_basic.word_pct', { defaultValue: 'Word overlap (stop-words stripped)' })}
                  </div>
                  <div className="text-xl font-bold font-mono">{result.wordPct.toFixed(1)}%</div>
                </div>
              </div>

              {result.sharedPhrases.length > 0 ? (
                <div className="space-y-2">
                  <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                    {t('plagiarism_checker_basic.shared_heading', { defaultValue: 'Shared phrases' })} ({result.sharedPhrases.length})
                  </Label>
                  <ul className="space-y-1" data-testid="plag-shared-list">
                    {result.sharedPhrases.slice(0, 25).map((p, idx) => (
                      <li key={idx} className="font-mono text-xs rounded-md border bg-amber-500/5 border-amber-500/30 px-2 py-1" data-testid={`plag-shared-${idx}`}>
                        "{p}"
                      </li>
                    ))}
                  </ul>
                  {result.sharedPhrases.length > 25 ? (
                    <p className="text-[10px] text-muted-foreground">
                      {t('plagiarism_checker_basic.shared_more', { defaultValue: '… {n} more shared phrases', n: result.sharedPhrases.length - 25 })}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground" data-testid="plag-no-shared">
                  {t('plagiarism_checker_basic.no_shared', { defaultValue: 'No matching phrases at this n-gram length.' })}
                </p>
              )}

              <Badge variant="outline" className="text-[10px]">
                {t('plagiarism_checker_basic.privacy_chip', { defaultValue: 'Self-check only — texts never leave your browser.' })}
              </Badge>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="plag-empty">
              {t('plagiarism_checker_basic.empty', { defaultValue: 'Paste both Text A and Text B above to see the similarity score and shared phrases.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
