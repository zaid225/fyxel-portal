// ToolEnrichmentSections — Batch 5 v1.
//
// Renders per-tool enrichment metadata (use-cases, examples, FAQ) that comes
// in via `tool.metadata` (JSONB on the backend — untyped at runtime). All
// reads are defensive (Array.isArray + typeof checks) so a malformed payload
// silently produces no output rather than throwing.
//
// Locale: `tools` namespace — keys under `enrichment.*` (Part C).
// Consumed by <ToolPageShell> after the <main> runner body.

import { useTranslation } from 'react-i18next';

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { PublicTool } from '@/hooks/useToolsCatalog';

interface Props {
  tool: PublicTool;
}

/** Narrow a raw JSONB value to a string[] defensively. */
function toStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const arr = value.filter((v) => typeof v === 'string') as string[];
  return arr.length > 0 ? arr : null;
}

/** Narrow a raw JSONB value to the examples shape defensively. */
function toExamples(
  value: unknown,
): { title: string; input: string; output: string }[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const arr = value.filter(
    (v) =>
      v !== null &&
      typeof v === 'object' &&
      typeof (v as Record<string, unknown>).title === 'string' &&
      typeof (v as Record<string, unknown>).input === 'string' &&
      typeof (v as Record<string, unknown>).output === 'string',
  ) as { title: string; input: string; output: string }[];
  return arr.length > 0 ? arr : null;
}

/** Narrow a raw JSONB value to the faq shape defensively. */
function toFaqItems(value: unknown): { q: string; a: string }[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const arr = value.filter(
    (v) =>
      v !== null &&
      typeof v === 'object' &&
      typeof (v as Record<string, unknown>).q === 'string' &&
      typeof (v as Record<string, unknown>).a === 'string',
  ) as { q: string; a: string }[];
  return arr.length > 0 ? arr : null;
}

export function ToolEnrichmentSections({ tool }: Props) {
  const { t } = useTranslation('tools');

  const meta = tool.metadata;
  if (!meta) return null;

  const useCases = toStringArray(meta.use_cases);
  const examples = toExamples(meta.examples);
  const faqItems = toFaqItems(meta.faq);

  // If none of the three sections have data, render nothing.
  if (!useCases && !examples && !faqItems) return null;

  return (
    <div className="space-y-6">
      {/* ── Use cases ─────────────────────────────────────────────────── */}
      {useCases ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('enrichment.use_cases_heading')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
              {useCases.map((uc, i) => (
                <li key={i}>{uc}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* ── Examples ──────────────────────────────────────────────────── */}
      {examples ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('enrichment.examples_heading')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {examples.map((ex, i) => (
              <div key={i} className="space-y-1">
                <p className="text-sm font-semibold">{ex.title}</p>
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {t('enrichment.example_input')}:
                  </span>{' '}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                    {ex.input}
                  </code>
                </p>
                <p className="text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {t('enrichment.example_output')}:
                  </span>{' '}
                  <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                    {ex.output}
                  </code>
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* ── FAQ ───────────────────────────────────────────────────────── */}
      {faqItems ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('enrichment.faq_heading')}</CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <Accordion type="single" collapsible>
              {faqItems.map((item, i) => (
                <AccordionItem key={i} value={`faq-${i}`}>
                  <AccordionTrigger>{item.q}</AccordionTrigger>
                  <AccordionContent>{item.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
