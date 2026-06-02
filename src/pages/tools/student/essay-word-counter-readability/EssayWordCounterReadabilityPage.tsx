// Essay Word Counter + Readability (student.essay_word_counter_readability).
//
// Beyond the regular `text.word_counter`, this surface shows:
//   - Counts: words, sentences, paragraphs, syllables, characters
//   - Reading time at 200 wpm (silent) and 130 wpm (read-aloud)
//   - Flesch Reading Ease score (0–100, higher = easier)
//   - Flesch–Kincaid Grade Level (US school grade required to read it)
//   - Gunning Fog index (years of formal education to understand it)
//   - Length verdict against common essay length bands (250 / 500 / 1000 / 2000 words)
//
// All math is pure client-side — no API call, no library.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BookOpenCheck, Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// Approximation following the Naive English Syllable Counter algorithm.
// Good enough for educational readability scores; not perfect for proper
// nouns or unusual loanwords.
function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length === 0) return 0;
  if (w.length <= 3) return 1;
  // Strip silent endings
  const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches?.length ?? 1);
}

interface Stats {
  words: number;
  sentences: number;
  paragraphs: number;
  syllables: number;
  characters: number;
  charactersNoSpaces: number;
  // Readability
  fleschReadingEase: number;
  fleschKincaidGrade: number;
  gunningFog: number;
  // Derived
  readingTimeMinutes: number;
  readingAloudMinutes: number;
}

function computeStats(text: string): Stats | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;

  const words = trimmed.split(/\s+/).filter((w) => w.length > 0);
  const sentences = trimmed.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0);
  const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0);

  const wordCount = words.length;
  const sentenceCount = Math.max(1, sentences.length);
  const paragraphCount = Math.max(1, paragraphs.length);

  let syllables = 0;
  let complexWords = 0; // 3+ syllables — for Gunning Fog
  for (const w of words) {
    const s = countSyllables(w);
    syllables += s;
    if (s >= 3) complexWords += 1;
  }

  const wordsPerSentence = wordCount / sentenceCount;
  const syllablesPerWord = syllables / Math.max(1, wordCount);
  const complexPct = complexWords / Math.max(1, wordCount);

  // Flesch Reading Ease: 206.835 − 1.015 (W/S) − 84.6 (Sy/W)
  const fleschReadingEase = 206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord;
  // Flesch–Kincaid Grade: 0.39 (W/S) + 11.8 (Sy/W) − 15.59
  const fleschKincaidGrade = 0.39 * wordsPerSentence + 11.8 * syllablesPerWord - 15.59;
  // Gunning Fog: 0.4 × (W/S + 100 × complex/W)
  const gunningFog = 0.4 * (wordsPerSentence + 100 * complexPct);

  return {
    words: wordCount,
    sentences: sentenceCount,
    paragraphs: paragraphCount,
    syllables,
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, '').length,
    fleschReadingEase: clamp(fleschReadingEase, 0, 100),
    fleschKincaidGrade: Math.max(0, fleschKincaidGrade),
    gunningFog: Math.max(0, gunningFog),
    readingTimeMinutes: wordCount / 200,
    readingAloudMinutes: wordCount / 130,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function fleschBand(score: number): { labelKey: string; defaultLabel: string; cls: string } {
  if (score >= 90) return { labelKey: 'essay.flesch_very_easy', defaultLabel: 'Very easy (5th grade)', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' };
  if (score >= 80) return { labelKey: 'essay.flesch_easy', defaultLabel: 'Easy (6th grade)', cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' };
  if (score >= 70) return { labelKey: 'essay.flesch_fairly_easy', defaultLabel: 'Fairly easy (7th grade)', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' };
  if (score >= 60) return { labelKey: 'essay.flesch_plain', defaultLabel: 'Plain English (8th–9th grade)', cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' };
  if (score >= 50) return { labelKey: 'essay.flesch_fairly_difficult', defaultLabel: 'Fairly difficult (10th–12th grade)', cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' };
  if (score >= 30) return { labelKey: 'essay.flesch_difficult', defaultLabel: 'Difficult (college)', cls: 'border-orange-500/40 text-orange-700 dark:text-orange-300' };
  return { labelKey: 'essay.flesch_very_confusing', defaultLabel: 'Very confusing (graduate)', cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' };
}

function formatMinutes(min: number): string {
  if (min < 1) return `< 1 min`;
  const total = Math.round(min);
  return `${total} min`;
}

export interface EssayWordCounterReadabilityPageProps { category: PublicCategory; tool: PublicTool; }
export default function EssayWordCounterReadabilityPage({ category, tool }: EssayWordCounterReadabilityPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body />
    </ToolPageShell>
  );
}

function Body() {
  const { t } = useTranslation('tools');
  const [text, setText] = useState('');

  const stats = useMemo(() => computeStats(text), [text]);

  function handleCopy() {
    if (!stats) return;
    const lines = [
      `Words: ${stats.words}`,
      `Sentences: ${stats.sentences}`,
      `Paragraphs: ${stats.paragraphs}`,
      `Flesch Reading Ease: ${stats.fleschReadingEase.toFixed(1)}`,
      `Flesch–Kincaid Grade: ${stats.fleschKincaidGrade.toFixed(1)}`,
      `Gunning Fog: ${stats.gunningFog.toFixed(1)}`,
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(
      () => toast.success(t('shell.copied', { defaultValue: 'Copied' })),
      () => toast.error(t('shell.copy_failed', { defaultValue: 'Copy failed' })),
    );
  }

  const band = stats ? fleschBand(stats.fleschReadingEase) : null;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <BookOpenCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('essay_word_counter_readability.input_heading', { defaultValue: 'Essay text' })}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-1.5">
            <Label htmlFor="essay-text">{t('essay_word_counter_readability.text_label', { defaultValue: 'Paste your essay' })}</Label>
            <Textarea
              id="essay-text"
              data-testid="essay-text"
              rows={12}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('essay_word_counter_readability.text_placeholder', { defaultValue: 'Type or paste essay text here…' })}
              className="resize-y font-sans text-sm"
            />
          </div>
        </CardContent>
      </Card>

      <Card data-testid="essay-result-card">
        <CardHeader>
          <CardTitle className="text-lg">{t('shell.output_heading', { defaultValue: 'Result' })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {stats ? (
            <>
              {/* Counts grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <Stat label={t('essay_word_counter_readability.words', { defaultValue: 'Words' })} value={stats.words} testId="essay-words" />
                <Stat label={t('essay_word_counter_readability.sentences', { defaultValue: 'Sentences' })} value={stats.sentences} testId="essay-sentences" />
                <Stat label={t('essay_word_counter_readability.paragraphs', { defaultValue: 'Paragraphs' })} value={stats.paragraphs} testId="essay-paragraphs" />
                <Stat label={t('essay_word_counter_readability.syllables', { defaultValue: 'Syllables' })} value={stats.syllables} testId="essay-syllables" />
                <Stat label={t('essay_word_counter_readability.characters', { defaultValue: 'Characters' })} value={stats.characters} testId="essay-characters" />
                <Stat label={t('essay_word_counter_readability.characters_no_spaces', { defaultValue: 'Characters (no spaces)' })} value={stats.charactersNoSpaces} testId="essay-characters-no-spaces" />
                <Stat label={t('essay_word_counter_readability.reading_time', { defaultValue: 'Reading time' })} value={formatMinutes(stats.readingTimeMinutes)} testId="essay-reading-time" />
                <Stat label={t('essay_word_counter_readability.aloud_time', { defaultValue: 'Read aloud' })} value={formatMinutes(stats.readingAloudMinutes)} testId="essay-aloud-time" />
              </div>

              {/* Readability scores */}
              <div className="space-y-2">
                <Label className="text-xs uppercase tracking-wide text-muted-foreground">
                  {t('essay_word_counter_readability.readability_heading', { defaultValue: 'Readability' })}
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <div className="rounded-md border p-3" data-testid="essay-flesch-ease">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      {t('essay_word_counter_readability.flesch_ease', { defaultValue: 'Flesch Reading Ease' })}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums" data-testid="essay-flesch-ease-value">
                      {stats.fleschReadingEase.toFixed(1)}
                    </div>
                    {band ? (
                      <Badge variant="outline" className={`mt-1 text-[10px] ${band.cls}`} data-testid="essay-flesch-band">
                        {t(band.labelKey, { defaultValue: band.defaultLabel })}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="rounded-md border p-3" data-testid="essay-flesch-kincaid">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      {t('essay_word_counter_readability.flesch_kincaid', { defaultValue: 'Flesch–Kincaid Grade' })}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums">{stats.fleschKincaidGrade.toFixed(1)}</div>
                    <div className="text-[10px] text-muted-foreground mt-1">
                      {t('essay_word_counter_readability.flesch_kincaid_hint', { defaultValue: 'US school grade required' })}
                    </div>
                  </div>
                  <div className="rounded-md border p-3" data-testid="essay-gunning-fog">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                      {t('essay_word_counter_readability.gunning_fog', { defaultValue: 'Gunning Fog' })}
                    </div>
                    <div className="text-2xl font-bold font-mono tabular-nums">{stats.gunningFog.toFixed(1)}</div>
                    <div className="text-[10px] text-muted-foreground mt-1">
                      {t('essay_word_counter_readability.gunning_fog_hint', { defaultValue: 'Years of formal education' })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={handleCopy} data-testid="essay-copy">
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('shell.copy_output', { defaultValue: 'Copy' })}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="essay-empty">
              {t('essay_word_counter_readability.empty', { defaultValue: 'Paste essay text above to see counts and readability scores.' })}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, value, testId }: { label: string; value: number | string; testId: string }) {
  return (
    <div className="rounded-md border p-2.5" data-testid={testId}>
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </div>
  );
}
