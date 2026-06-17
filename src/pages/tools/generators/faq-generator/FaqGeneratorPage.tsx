// FAQ Generator page (generators.faq_generator — Batch 2 / Issue 15).
//
// Two tabs:
//   AI    — POST inputs to /api/ai/run/generators.faq_generator via aiRunner,
//            parse the returned text blob into FAQItem[] via parseFaqText().
//   Random — call generatorsRunner locally (deterministic template-based,
//             no network), receive res.outputs.items: FAQItem[] directly.
//
// Shared output below the tabs:
//   - Editable Q/A cards (inline Input + Textarea per item).
//   - Copy-all and per-card copy buttons.
//   - Export dropdown: JSON / Markdown / HTML / FAQPage JSON-LD.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Braces, Copy, Download, FileText, Play, RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { aiRunner } from '@/lib/runners/ai-runner';
import { generatorsRunner } from '@/lib/runners/generators-runner';
import { toJson, toMarkdown, toHtml, toFaqPageJsonLd } from '@/lib/faq/faq-export';
import type { FAQItem } from '@/lib/faq/faq-export';
import type { PublicCategory, PublicTool } from '@/hooks/useToolsCatalog';

// ─── Exported so it can be unit-tested ───────────────────────────────────────

/**
 * Parse raw AI text output (one or more Q:/A: pairs separated by blank lines)
 * into FAQItem[]. Tolerant: no-prefix blocks split on first/rest lines.
 */
export function parseFaqText(raw: string, source: FAQItem['source']): FAQItem[] {
  const blocks = raw.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const items: FAQItem[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;

    const qLine = lines.find((l) => /^\s*Q[:.\)]\s*/i.test(l));
    const aLine = lines.find((l) => /^\s*A[:.\)]\s*/i.test(l));

    let question: string;
    let answer: string;

    if (qLine) {
      question = qLine.replace(/^\s*Q[:.\)]\s*/i, '').trim();
      if (aLine) {
        answer = aLine.replace(/^\s*A[:.\)]\s*/i, '').trim();
        // Collect any continuation lines after the A: line
        const aIdx = lines.indexOf(aLine);
        const rest = lines
          .slice(aIdx + 1)
          .filter((l) => !/^\s*Q[:.\)]\s*/i.test(l))
          .join(' ');
        if (rest) answer = `${answer} ${rest}`.trim();
      } else {
        // Everything that isn't the Q line becomes the answer
        answer = lines.filter((l) => l !== qLine).join(' ').trim();
      }
    } else {
      // No Q: prefix — use first line as question, rest as answer
      question = lines[0]!;
      answer = lines.slice(1).join(' ').trim();
    }

    if (!question) continue;

    items.push({
      id: crypto.randomUUID(),
      question,
      answer,
      source,
    });
  }

  return items;
}

// ─── Plain-text formatter ─────────────────────────────────────────────────────

function toPlainText(items: FAQItem[]): string {
  return items.map((i) => `Q: ${i.question}\nA: ${i.answer}`).join('\n\n');
}

// ─── Download helper ─────────────────────────────────────────────────────────

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Page shell ──────────────────────────────────────────────────────────────

export interface FaqGeneratorPageProps {
  category: PublicCategory;
  tool: PublicTool;
}

export default function FaqGeneratorPage({ category, tool }: FaqGeneratorPageProps) {
  return (
    <ToolPageShell category={category} tool={tool}>
      <Body toolFullSlug={`/tools/${category.slug}/${tool.slug}`} />
    </ToolPageShell>
  );
}

// ─── AI tab state ─────────────────────────────────────────────────────────────

interface AiInputs {
  text: string;
  count: string;
  tone: string;
  answer_length: string;
  seo: boolean;
}

const AI_DEFAULTS: AiInputs = {
  text: '',
  count: '5',
  tone: 'neutral',
  answer_length: 'medium',
  seo: false,
};

// ─── Random tab state ─────────────────────────────────────────────────────────

interface RandomInputs {
  count: string;
  business_type: string;
  question_style: string;
  tone: string;
  answer_length: string;
}

const RANDOM_DEFAULTS: RandomInputs = {
  count: '5',
  business_type: 'generic',
  question_style: 'informational',
  tone: 'neutral',
  answer_length: 'medium',
};

// ─── Shared run status ───────────────────────────────────────────────────────

type Status = 'idle' | 'running' | 'success' | 'error';

interface RunState {
  status: Status;
  errorCode: string | null;
  errorMessage: string | null;
}

const INITIAL_RUN: RunState = { status: 'idle', errorCode: null, errorMessage: null };

// ─── Body ────────────────────────────────────────────────────────────────────

interface BodyProps {
  toolFullSlug: string;
}

function Body({ toolFullSlug }: BodyProps) {
  const { t } = useTranslation('tools');

  // Shared output state
  const [items, setItems] = useState<FAQItem[]>([]);
  const [runState, setRunState] = useState<RunState>(INITIAL_RUN);
  const [notice, setNotice] = useState<string | null>(null);

  // AI tab inputs
  const [aiInputs, setAiInputs] = useState<AiInputs>(AI_DEFAULTS);

  // Random tab inputs
  const [randomInputs, setRandomInputs] = useState<RandomInputs>(RANDOM_DEFAULTS);

  const isRunning = runState.status === 'running';

  // ─── AI tab handler ────────────────────────────────────────────────────────

  async function handleAiRun() {
    if (!aiInputs.text.trim()) {
      toast.error(t('faq_generator.ai_text_required'));
      return;
    }
    setRunState({ status: 'running', errorCode: null, errorMessage: null });
    setNotice(null);
    setItems([]);

    const res = await aiRunner.run({
      toolId: 'generators.faq_generator',
      toolSlug: toolFullSlug,
      inputs: {
        text: aiInputs.text,
        count: Number(aiInputs.count),
        tone: aiInputs.tone,
        answer_length: aiInputs.answer_length,
        seo: aiInputs.seo,
      },
    });

    if (res.ok) {
      const rawText = typeof res.outputs?.text === 'string' ? res.outputs.text : '';
      const parsed = parseFaqText(rawText, 'ai');
      setItems(parsed);
      setRunState({ status: 'success', errorCode: null, errorMessage: null });
      const wantCount = Number(aiInputs.count);
      if (parsed.length < wantCount) {
        setNotice(t('faq_generator.short_count', { got: parsed.length, want: wantCount }));
      }
    } else {
      setRunState({ status: 'error', errorCode: res.errorCode, errorMessage: res.errorMessage });
    }
  }

  // ─── Random tab handler ───────────────────────────────────────────────────

  async function handleRandomRun() {
    setRunState({ status: 'running', errorCode: null, errorMessage: null });
    setNotice(null);
    setItems([]);

    const res = await generatorsRunner.run({
      toolId: 'generators.faq_generator',
      toolSlug: toolFullSlug,
      inputs: {
        count: Number(randomInputs.count),
        business_type: randomInputs.business_type,
        question_style: randomInputs.question_style,
        tone: randomInputs.tone,
        answer_length: randomInputs.answer_length,
        seed: crypto.randomUUID(),
      },
    });

    if (res.ok) {
      const outputItems = (res.outputs as { items?: FAQItem[] }).items ?? [];
      setItems(outputItems);
      setRunState({ status: 'success', errorCode: null, errorMessage: null });
    } else {
      setRunState({ status: 'error', errorCode: res.errorCode, errorMessage: res.errorMessage });
    }
  }

  // ─── Item mutation helpers ────────────────────────────────────────────────

  function updateItem(id: string, field: 'question' | 'answer', value: string) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  // ─── Copy helpers ─────────────────────────────────────────────────────────

  async function copyItem(item: FAQItem) {
    try {
      await navigator.clipboard.writeText(`Q: ${item.question}\nA: ${item.answer}`);
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  async function copyAll() {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(toPlainText(items));
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  async function copyAsText() {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(toPlainText(items));
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  async function copyAsJson() {
    if (items.length === 0) return;
    try {
      await navigator.clipboard.writeText(toJson(items));
      toast.success(t('shell.copied'));
    } catch {
      toast.error(t('shell.copy_failed'));
    }
  }

  // ─── Error display ────────────────────────────────────────────────────────

  const errorBlurb =
    runState.errorCode === 'VALIDATION_FAILED'
      ? t('shell.error_validation')
      : runState.errorCode === 'NOT_IMPLEMENTED'
        ? t('shell.error_not_implemented')
        : t('shell.error_unknown');

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      <Tabs defaultValue="ai">
        <TabsList>
          <TabsTrigger value="ai" data-testid="faq-tab-ai">
            {t('faq_generator.tab_ai')}
          </TabsTrigger>
          <TabsTrigger value="random" data-testid="faq-tab-random">
            {t('faq_generator.tab_random')}
          </TabsTrigger>
        </TabsList>

        {/* ── AI Tab ──────────────────────────────────────────────────────── */}
        <TabsContent value="ai" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="faq-ai-text">{t('faq_generator.ai_text_label')}</Label>
                <Textarea
                  id="faq-ai-text"
                  data-testid="faq-ai-text"
                  rows={8}
                  value={aiInputs.text}
                  onChange={(e) => setAiInputs((p) => ({ ...p, text: e.target.value }))}
                  placeholder={t('faq_generator.ai_text_placeholder')}
                  className="resize-y font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground">{t('faq_generator.ai_text_help')}</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
                <div className="space-y-2">
                  <Label htmlFor="faq-ai-count">{t('faq_generator.count_label')}</Label>
                  <Select
                    value={aiInputs.count}
                    onValueChange={(v) => setAiInputs((p) => ({ ...p, count: v }))}
                  >
                    <SelectTrigger id="faq-ai-count" data-testid="faq-ai-count">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['3', '5', '8', '10'].map((n) => (
                        <SelectItem key={n} value={n}>
                          {t('faq_generator.count_options', { count: n })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-ai-tone">{t('faq_generator.tone_label')}</Label>
                  <Select
                    value={aiInputs.tone}
                    onValueChange={(v) => setAiInputs((p) => ({ ...p, tone: v }))}
                  >
                    <SelectTrigger id="faq-ai-tone" data-testid="faq-ai-tone">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['neutral', 'formal', 'casual', 'friendly'].map((tone) => (
                        <SelectItem key={tone} value={tone}>
                          {t(`faq_generator.tone_options.${tone}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-ai-answer-length">
                    {t('faq_generator.answer_length_label')}
                  </Label>
                  <Select
                    value={aiInputs.answer_length}
                    onValueChange={(v) => setAiInputs((p) => ({ ...p, answer_length: v }))}
                  >
                    <SelectTrigger id="faq-ai-answer-length" data-testid="faq-ai-answer-length">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['short', 'medium', 'long'].map((len) => (
                        <SelectItem key={len} value={len}>
                          {t(`faq_generator.answer_length_options.${len}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="block">{t('faq_generator.seo_label')}</Label>
                  <div className="flex items-center gap-2 pt-1">
                    <Switch
                      id="faq-ai-seo"
                      data-testid="faq-ai-seo"
                      checked={aiInputs.seo}
                      onCheckedChange={(v) => setAiInputs((p) => ({ ...p, seo: v }))}
                    />
                    <Label htmlFor="faq-ai-seo" className="cursor-pointer text-sm text-muted-foreground">
                      {t('faq_generator.seo_help')}
                    </Label>
                  </div>
                </div>
              </div>

              <div>
                <Button
                  data-testid="faq-ai-run"
                  size="lg"
                  onClick={handleAiRun}
                  disabled={isRunning || !aiInputs.text.trim()}
                  className="gap-2"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {isRunning ? t('shell.running_cta') : t('shell.run_cta')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Random Tab ──────────────────────────────────────────────────── */}
        <TabsContent value="random" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('shell.input_heading')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="faq-rnd-count">{t('faq_generator.count_label')}</Label>
                  <Select
                    value={randomInputs.count}
                    onValueChange={(v) => setRandomInputs((p) => ({ ...p, count: v }))}
                  >
                    <SelectTrigger id="faq-rnd-count" data-testid="faq-rnd-count">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['3', '5', '8', '10'].map((n) => (
                        <SelectItem key={n} value={n}>
                          {t('faq_generator.count_options', { count: n })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-rnd-business">{t('faq_generator.business_type_label')}</Label>
                  <Select
                    value={randomInputs.business_type}
                    onValueChange={(v) => setRandomInputs((p) => ({ ...p, business_type: v }))}
                  >
                    <SelectTrigger id="faq-rnd-business" data-testid="faq-rnd-business">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['generic', 'saas', 'ecommerce', 'agency', 'restaurant'].map((bt) => (
                        <SelectItem key={bt} value={bt}>
                          {t(`faq_generator.business_type_options.${bt}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-rnd-style">{t('faq_generator.question_style_label')}</Label>
                  <Select
                    value={randomInputs.question_style}
                    onValueChange={(v) => setRandomInputs((p) => ({ ...p, question_style: v }))}
                  >
                    <SelectTrigger id="faq-rnd-style" data-testid="faq-rnd-style">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['informational', 'transactional', 'support'].map((style) => (
                        <SelectItem key={style} value={style}>
                          {t(`faq_generator.question_style_options.${style}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-rnd-tone">{t('faq_generator.tone_label')}</Label>
                  <Select
                    value={randomInputs.tone}
                    onValueChange={(v) => setRandomInputs((p) => ({ ...p, tone: v }))}
                  >
                    <SelectTrigger id="faq-rnd-tone" data-testid="faq-rnd-tone">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['neutral', 'formal', 'casual', 'friendly'].map((tone) => (
                        <SelectItem key={tone} value={tone}>
                          {t(`faq_generator.tone_options.${tone}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faq-rnd-answer-length">
                    {t('faq_generator.answer_length_label')}
                  </Label>
                  <Select
                    value={randomInputs.answer_length}
                    onValueChange={(v) => setRandomInputs((p) => ({ ...p, answer_length: v }))}
                  >
                    <SelectTrigger id="faq-rnd-answer-length" data-testid="faq-rnd-answer-length">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['short', 'medium', 'long'].map((len) => (
                        <SelectItem key={len} value={len}>
                          {t(`faq_generator.answer_length_options.${len}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Button
                  data-testid="faq-rnd-run"
                  size="lg"
                  onClick={handleRandomRun}
                  disabled={isRunning}
                  className="gap-2"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {isRunning ? t('shell.running_cta') : t('faq_generator.regenerate_cta')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ── Error alert ────────────────────────────────────────────────────── */}
      {runState.status === 'error' ? (
        <Alert variant="destructive" data-testid="faq-error">
          <AlertTitle>{errorBlurb}</AlertTitle>
          {runState.errorMessage ? (
            <AlertDescription className="break-words">{runState.errorMessage}</AlertDescription>
          ) : null}
        </Alert>
      ) : null}

      {/* ── Short-count notice ─────────────────────────────────────────────── */}
      {notice ? (
        <Alert data-testid="faq-notice">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      ) : null}

      {/* ── Output ────────────────────────────────────────────────────────── */}
      {items.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-lg">{t('shell.output_heading')}</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyAll}
                  data-testid="faq-copy-all"
                  className="gap-2"
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('faq_generator.copy_all')}
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyAsText}
                  data-testid="faq-copy-text"
                  className="gap-2"
                >
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  {t('faq_generator.copy_text')}
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={copyAsJson}
                  data-testid="faq-copy-json"
                  className="gap-2"
                >
                  <Braces className="h-4 w-4" aria-hidden="true" />
                  {t('faq_generator.copy_json')}
                </Button>

                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-2" data-testid="faq-export-trigger">
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('faq_generator.export_label')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      onClick={() => download('faq.txt', toPlainText(items), 'text/plain')}
                      data-testid="faq-export-text"
                    >
                      {t('faq_generator.export_text')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => download('faq.json', toJson(items), 'application/json')}
                      data-testid="faq-export-json"
                    >
                      {t('faq_generator.export_json')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => download('faq.md', toMarkdown(items), 'text/markdown')}
                      data-testid="faq-export-md"
                    >
                      {t('faq_generator.export_markdown')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => download('faq.html', toHtml(items), 'text/html')}
                      data-testid="faq-export-html"
                    >
                      {t('faq_generator.export_html')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() =>
                        download('faq.schema.json', toFaqPageJsonLd(items), 'application/json')
                      }
                      data-testid="faq-export-schema"
                    >
                      {t('faq_generator.export_schema')}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {items.map((item, idx) => (
              <FaqCard
                key={item.id}
                item={item}
                index={idx}
                onUpdate={updateItem}
                onCopy={copyItem}
                onRemove={removeItem}
                t={t}
              />
            ))}
          </CardContent>
        </Card>
      ) : runState.status === 'success' ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-muted-foreground" data-testid="faq-empty">
              {t('faq_generator.no_items')}
            </p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

// ─── FAQ card component ───────────────────────────────────────────────────────

interface FaqCardProps {
  item: FAQItem;
  index: number;
  onUpdate: (id: string, field: 'question' | 'answer', value: string) => void;
  onCopy: (item: FAQItem) => void;
  onRemove: (id: string) => void;
  t: (key: string) => string;
}

function FaqCard({ item, index, onUpdate, onCopy, onRemove, t }: FaqCardProps) {
  return (
    <div
      className="rounded-md border bg-card p-4 space-y-3"
      data-testid={`faq-card-${index}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {t('faq_generator.question_label')} {index + 1}
        </span>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCopy(item)}
            aria-label={t('faq_generator.copy_item_label')}
            data-testid={`faq-copy-${index}`}
            className="h-7 w-7 p-0"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onRemove(item.id)}
            aria-label={t('faq_generator.remove_label')}
            data-testid={`faq-remove-${index}`}
            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="space-y-1">
        <Label htmlFor={`faq-q-${item.id}`} className="text-xs text-muted-foreground">
          {t('faq_generator.q_label')}
        </Label>
        <Input
          id={`faq-q-${item.id}`}
          value={item.question}
          onChange={(e) => onUpdate(item.id, 'question', e.target.value)}
          className="font-medium"
          data-testid={`faq-q-${index}`}
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor={`faq-a-${item.id}`} className="text-xs text-muted-foreground">
          {t('faq_generator.a_label')}
        </Label>
        <Textarea
          id={`faq-a-${item.id}`}
          value={item.answer}
          onChange={(e) => onUpdate(item.id, 'answer', e.target.value)}
          rows={3}
          className="resize-y text-sm"
          data-testid={`faq-a-${index}`}
        />
      </div>
    </div>
  );
}
