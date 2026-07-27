// Typed program event taxonomy — 4-tools program (PPT builder, Card maker,
// Domain valuation, cross-cutting billing) Phase 0 Task 8.
//
// PostHog dropped, in-house telemetry only
// -----------------------------------------------------------------------
// User decision 2026-07-27: PostHog is dropped platform-wide. Fyxel uses
// its own in-house event tracking + rrweb session replay (built in other
// pipelines). This module does NOT add a new vendor, SDK, or ingest proxy
// — it wraps the EXISTING `capture()` transport in `src/lib/telemetry.ts`
// (consent-gated, feature-detected against `window.posthog.capture` today,
// swap-ready for the in-house client, error-swallowing so a broken
// provider never breaks product UI). See `telemetry.ts` module doc for the
// full transport contract; this module only adds compile-time typing for
// the §14 event dictionary on top of it.
//
// Why a discriminated union + a single generic capture function
// -----------------------------------------------------------------------
// `telemetry.ts`'s existing pattern is one hand-written method per event
// (`telemetry.bellOpened(props)`). The §14 dictionary is 24 events shared
// across three product surfaces that don't otherwise share a module, so
// instead of 24 near-identical methods this file defines one discriminated
// union (`ProgramEvent`) and one generic `captureProgramEvent(name, props)`
// whose second parameter's type is derived from the first argument via
// `Extract<...>` — call sites get full autocomplete + compile-time
// prop-shape checking without 24 hand-written wrapper functions.
//
// No PII (type-level contract)
// -----------------------------------------------------------------------
// Every prop type below is deliberately scoped to non-identifying values —
// ids, enums, counts, durations, cost figures. There is no `email`, `name`,
// or freeform user-text field anywhere in `ProgramEvent`; a reviewer adding
// a new event variant must keep that invariant (PRD-19 §4.1 consent scope
// assumes analytics events carry no direct identifiers — PostHog/the
// in-house client stamps the actor id separately via identify(), same
// contract `telemetry.ts` already documents for `user_id`).

import { capture } from '@/lib/telemetry';

/** Tools sharing the `ppt` | `card` distinction across template/editor events. */
type DeckOrCardTool = 'ppt' | 'card';

export type ProgramEvent =
  | { name: 'template_viewed'; props: { tool: DeckOrCardTool; template_id: string } }
  | {
      name: 'template_selected';
      props: { tool: DeckOrCardTool; template_id: string; is_pro: boolean };
    }
  | { name: 'editor_opened'; props: { tool: DeckOrCardTool } }
  | {
      name: 'element_added';
      props: { element_type: 'text' | 'image' | 'shape' | 'chart' | 'group' };
    }
  | { name: 'project_created'; props: { tool: DeckOrCardTool; from_template: boolean } }
  | { name: 'ai_generation_started'; props: AiGenerationProps }
  | { name: 'ai_generation_completed'; props: AiGenerationProps }
  | { name: 'ai_generation_failed'; props: AiGenerationProps }
  | { name: 'bg_removal_completed'; props: Record<string, never> }
  | { name: 'export_started'; props: ExportProps }
  | { name: 'export_completed'; props: ExportProps }
  | { name: 'export_failed'; props: ExportProps }
  | {
      name: 'domain_valued';
      props: { tld: string; cached: boolean; source: 'replicate' | 'self_hosted' };
    }
  | { name: 'bulk_valuation_started'; props: { row_count: number } }
  | {
      name: 'bulk_valuation_completed';
      props: { row_count: number; duration_ms: number };
    }
  | { name: 'bulk_valuation_failed'; props: { row_count: number } }
  | { name: 'portfolio_created'; props: Record<string, never> }
  | { name: 'portfolio_domain_added'; props: Record<string, never> }
  | { name: 'revaluation_completed'; props: { portfolio_id: string } }
  | { name: 'alert_triggered'; props: Record<string, never> }
  | { name: 'report_shared'; props: { kind: 'domain' | 'portfolio' } }
  | { name: 'paywall_viewed'; props: { gate: string } }
  | { name: 'upgrade_clicked'; props: { gate: string } }
  | { name: 'subscription_purchased'; props: { plan: string } }
  | { name: 'subscription_cancelled'; props: Record<string, never> };

/** Shared prop shape for the three `ai_generation_*` lifecycle events. */
interface AiGenerationProps {
  feature: string;
  model?: string;
  tokens?: number;
  cost_usd?: number;
}

/** Shared prop shape for the three `export_*` lifecycle events. */
interface ExportProps {
  tool: 'ppt' | 'card' | 'domains';
  format: string;
  watermark: boolean;
  source: 'client' | 'processor';
}

/**
 * Fire a typed program-analytics event. Routes through the existing
 * `telemetry.ts` `capture()` transport verbatim — same consent gate, same
 * feature-detect, same error-swallow. `props`'s type is derived from
 * `name` via `Extract`, so passing the wrong shape (missing/extra/mistyped
 * fields) is a compile error, not a runtime surprise on a dashboard.
 *
 * Usage:
 *   captureProgramEvent('template_viewed', { tool: 'ppt', template_id: 't1' });
 *   captureProgramEvent('bg_removal_completed', {});
 */
export function captureProgramEvent<N extends ProgramEvent['name']>(
  name: N,
  props: Extract<ProgramEvent, { name: N }>['props'],
): void {
  capture(name, props as Record<string, unknown>);
}
