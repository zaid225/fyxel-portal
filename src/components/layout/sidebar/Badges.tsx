// Sidebar badges (sidebar PRD §6.7).
//
// Pill badges that annotate tool rows. Each carries an aria-label so screen
// readers announce its meaning (the visible text is an abbreviation). The
// `ToolBadges` helper emits the correct set in the canonical left→right
// order: New, Beta, Pro, Soon.
//
// Color pairs follow PRD §6.7 (light / dark): New=emerald, Beta=blue,
// Pro=amber, Soon=neutral. Tints use /15–/40 alpha so they sit quietly in a
// dense nav rather than shouting.

import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import type { PublicTool } from '@/hooks/useToolsCatalog';
import { isAiTool } from '@/lib/tools/is-ai-tool';

/** Days within which a tool is considered "new". */
const NEW_WINDOW_DAYS = 14;
const NEW_WINDOW_MS = NEW_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const PILL_BASE =
  'inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none';

function Badge({
  label,
  ariaLabel,
  className,
}: {
  label: string;
  ariaLabel: string;
  className: string;
}) {
  return (
    <span aria-label={ariaLabel} className={cn(PILL_BASE, className)}>
      {label}
    </span>
  );
}

export function NewBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <Badge
      label={t('nav:badge.new', { defaultValue: 'New' })}
      ariaLabel={t('nav:badge.new', { defaultValue: 'New' })}
      className="bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200"
    />
  );
}

export function BetaBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <Badge
      label={t('nav:badge.beta', { defaultValue: 'Beta' })}
      ariaLabel={t('nav:badge.beta', { defaultValue: 'Beta' })}
      className="bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
    />
  );
}

export function ProBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <Badge
      label={t('nav:badge.pro', { defaultValue: 'Pro' })}
      ariaLabel={t('nav:badge.pro_tool', { defaultValue: 'Pro tool' })}
      className="bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
    />
  );
}

export function SoonBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <Badge
      label={t('nav:badge.coming_soon_short', { defaultValue: 'Soon' })}
      ariaLabel={t('nav:badge.coming_soon', { defaultValue: 'Coming soon' })}
      className="bg-muted text-muted-foreground"
    />
  );
}

export function AiBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <Badge
      label={t('nav:badge.ai', { defaultValue: 'AI' })}
      ariaLabel={t('nav:badge.ai_tool', { defaultValue: 'AI-powered tool' })}
      className="bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200"
    />
  );
}

/** True when `created_at` parses and is within the New window. */
export function isNew(createdAt?: string | null): boolean {
  if (!createdAt) return false;
  const ts = Date.parse(createdAt);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < NEW_WINDOW_MS;
}

function readBoolMeta(metadata: PublicTool['metadata'], key: string): boolean {
  return (metadata as Record<string, unknown> | null)?.[key] === true;
}

/**
 * Emit the correct badge set for a tool in canonical order: New, Beta, Pro,
 * Soon. `comingSoon` is passed in by the caller so an inactive PARENT
 * category can force the Soon badge onto an otherwise-active tool.
 */
export function ToolBadges({
  tool,
  comingSoon,
}: {
  tool: PublicTool;
  comingSoon: boolean;
}) {
  const showAi = isAiTool(tool);
  const showNew = !comingSoon && isNew(tool.created_at);
  const showBeta = !comingSoon && readBoolMeta(tool.metadata, 'beta');
  const showPro = !comingSoon && tool.plan_gate !== 'free';

  return (
    <>
      {showAi ? <AiBadge /> : null}
      {showNew ? <NewBadge /> : null}
      {showBeta ? <BetaBadge /> : null}
      {showPro ? <ProBadge /> : null}
      {comingSoon ? <SoonBadge /> : null}
    </>
  );
}
