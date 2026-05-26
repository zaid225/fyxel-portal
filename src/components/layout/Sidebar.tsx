// Sidebar (T-38 → T-68: registry-driven rewrite).
//
// Tools section is now driven entirely by `GET /api/tools` via
// `useToolsCatalog` — there is no hardcoded category list, no hardcoded
// tool slugs, and no hardcoded icons in this file (icons resolve from the
// `tool_categories.icon` string via a typed lucide map).
//
// What this iteration covers (planning T-68 acceptance):
//   - TanStack Query with key ['tools','public-catalog'], staleTime 60s.
//   - Cross-session-persisted expand state via `useSidebarStore`
//     (Zustand `persist`, version buster — sidebar PRD v2 §6.5).
//   - Per-category collapsible group; tools render inside on expand.
//   - Auto-expand the category matching the current route (additive).
//   - Pro / Soon badges for plan-gated and coming-soon tools.
//   - Inactive categories (`is_active === false`) render as a greyed-out
//     collapsible group with non-clickable rows (sidebar PRD §5.6, §6.8).
//   - Loading skeleton, empty state, and recoverable error state.
//
// Out of scope here (later epics — see sidebar PRD v2 §13.1):
//   - In-sidebar `<input>` search with `/` shortcut.
//   - Radix Accordion primitive + animation timings.
//   - Mobile-specific tap-to-close-Sheet wiring.
//   - Cross-category `metadata.alsoIn` duplication.
//   - Sub-component split under `sidebar/` directory.
//
// Workspace + Account stay static per sidebar PRD §6.9 / §6.10 — those
// sections live entirely under app concerns (Dashboard, Settings, etc.)
// and never come from the tool registry.

import { useEffect } from 'react';
import { NavLink, useMatch } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Box,
  Braces,
  ChevronRight,
  Code2,
  FileImage,
  FileText,
  Image as ImageIcon,
  LayoutDashboard,
  Settings as SettingsIcon,
  Sparkles,
  Type,
  Video,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToolsCatalog, type PublicCategory, type PublicTool } from '@/hooks/useToolsCatalog';
import { useSidebarStore } from '@/stores/sidebarStore';

interface SidebarProps {
  className?: string;
}

// ---------------------------------------------------------------------------
// Static workspace + account groups (sidebar PRD §6.9 / §6.10).
// These never come from the registry — they describe app-shell pages.
// ---------------------------------------------------------------------------

interface StaticNavItem {
  title: string;
  i18nKey: string;
  href: string;
  icon: LucideIcon;
}

const WORKSPACE_ITEMS: StaticNavItem[] = [
  { title: 'Dashboard', i18nKey: 'item.dashboard', href: '/dashboard', icon: LayoutDashboard },
];

const ACCOUNT_ITEMS: StaticNavItem[] = [
  { title: 'Settings', i18nKey: 'item.settings', href: '/settings', icon: SettingsIcon },
];

// ---------------------------------------------------------------------------
// Icon resolver — typed, tree-shake-friendly subset.
// Names mirror nexvert-backend/src/db/seeds/tool-categories.ts `icon`
// values. Unknown names fall back to `Box`.
// ---------------------------------------------------------------------------

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Type,
  Braces,
  Code2,
  Image: ImageIcon,
  FileImage,
  FileText,
  Sparkles,
  Video,
};

function resolveCategoryIcon(name: string | null | undefined): LucideIcon {
  if (!name) return Box;
  return CATEGORY_ICONS[name] ?? Box;
}

// ---------------------------------------------------------------------------
// Public component.
// ---------------------------------------------------------------------------

export function Sidebar({ className }: SidebarProps) {
  const { t } = useTranslation(['nav']);

  return (
    <nav
      className={cn('flex flex-col gap-4 p-3', className)}
      aria-label={t('nav:primary_landmark')}
    >
      <StaticGroup
        groupTitle="Workspace"
        groupI18nKey="group.workspace"
        items={WORKSPACE_ITEMS}
      />

      <ToolsGroup />

      <StaticGroup
        groupTitle="Account"
        groupI18nKey="group.account"
        items={ACCOUNT_ITEMS}
      />
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Static group (Workspace, Account).
// ---------------------------------------------------------------------------

function StaticGroup({
  groupTitle,
  groupI18nKey,
  items,
}: {
  groupTitle: string;
  groupI18nKey: string;
  items: StaticNavItem[];
}) {
  const { t } = useTranslation(['nav']);
  return (
    <div>
      <GroupHeader title={groupTitle} i18nKey={groupI18nKey} />
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <NavLink
                to={item.href}
                end={item.href === '/dashboard'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
                    isActive
                      ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
                  )
                }
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="flex-1">
                  {t(`nav:${item.i18nKey}`, { defaultValue: item.title })}
                </span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tools group — registry-driven.
// ---------------------------------------------------------------------------

function ToolsGroup() {
  const { t } = useTranslation(['nav']);
  const query = useToolsCatalog();

  return (
    <div>
      <GroupHeader title="Tools" i18nKey="group.tools" /> {/* lint-i18n-ignore — defaultValue fallback per PRD-17 §5.8 ('Tools' is the canonical en-US value already in nav.json group.tools; this prop is a missing-key safety net) */}

      {query.isPending ? (
        <ToolsSkeleton />
      ) : query.isError ? (
        <ToolsError onRetry={() => void query.refetch()} />
      ) : query.data && query.data.length > 0 ? (
        <ul className="flex flex-col gap-0.5">
          {query.data.map((category) => (
            <CategoryRow key={category.id} category={category} />
          ))}
        </ul>
      ) : (
        <p className="px-2 py-1.5 text-xs text-sidebar-foreground/60">
          {t('nav:tools.empty_global')}
        </p>
      )}
    </div>
  );
}

function ToolsSkeleton() {
  return (
    <ul aria-hidden="true" className="flex flex-col gap-0.5">
      {Array.from({ length: 8 }).map((_, i) => (
        <li
          key={i}
          className="flex items-center gap-2 rounded-md px-2 py-1.5"
        >
          <span className="h-4 w-4 rounded bg-sidebar-accent/50 animate-pulse" />
          <span className="h-3 flex-1 rounded bg-sidebar-accent/40 animate-pulse" />
        </li>
      ))}
    </ul>
  );
}

function ToolsError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(['nav', 'common']);
  return (
    <div className="rounded-md border border-destructive/40 bg-destructive/5 px-2 py-2 text-xs text-sidebar-foreground">
      <div className="flex items-center gap-1.5 font-medium">
        <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
        {t('nav:tools.error_title')}
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 text-xs underline underline-offset-2 hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring rounded-sm"
      >
        {t('common:actions.retry')}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Category row — collapsible header + nested tool list.
// ---------------------------------------------------------------------------

function CategoryRow({ category }: { category: PublicCategory }) {
  const isComingSoon = !category.is_active;
  const Icon = resolveCategoryIcon(category.icon);

  const expanded = useSidebarStore((s) => s.expandedCategorySlugs.includes(category.slug));
  const toggleCategory = useSidebarStore((s) => s.toggleCategory);
  const expandCategory = useSidebarStore((s) => s.expandCategory);

  // Auto-expand the category that matches the current `/tools/:category[/:slug]`
  // route. Additive only — never collapses categories the user pinned open
  // (sidebar PRD v2 §6.5).
  const match = useMatch('/tools/:category/*');
  const matchesRoute = match?.params.category === category.slug;
  useEffect(() => {
    if (matchesRoute) expandCategory(category.slug);
  }, [matchesRoute, category.slug, expandCategory]);

  const panelId = `sidebar-cat-${category.slug}`;
  const headerId = `sidebar-cat-${category.slug}-trigger`;

  return (
    <li>
      <button
        type="button"
        id={headerId}
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => toggleCategory(category.slug)}
        className={cn(
          'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors',
          'text-sidebar-foreground hover:bg-sidebar-accent/40 hover:text-sidebar-accent-foreground',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          isComingSoon && 'opacity-60',
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span className="flex-1 text-left truncate">{category.name}</span>
        {isComingSoon ? <SoonBadge /> : null}
        <ChevronRight
          className={cn(
            'h-3.5 w-3.5 shrink-0 transition-transform',
            expanded && 'rotate-90',
            'motion-reduce:transition-none',
          )}
          aria-hidden="true"
        />
      </button>

      {expanded ? (
        <div id={panelId} role="region" aria-labelledby={headerId}>
          {category.tools.length === 0 ? (
            <EmptyCategoryHint />
          ) : (
            <ul className="flex flex-col gap-0.5 pl-6">
              {category.tools.map((tool) => (
                <ToolLink
                  key={tool.id}
                  tool={tool}
                  categorySlug={category.slug}
                  parentComingSoon={isComingSoon}
                />
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Tool link — NavLink for active tools, inert <div> for coming-soon rows.
// ---------------------------------------------------------------------------

function ToolLink({
  tool,
  categorySlug,
  parentComingSoon,
}: {
  tool: PublicTool;
  categorySlug: string;
  parentComingSoon: boolean;
}) {
  const meta = tool.metadata as { comingSoon?: boolean } | null | undefined;
  const isComingSoon = parentComingSoon || meta?.comingSoon === true;
  const isPro = tool.plan_gate !== 'free';

  const rowClasses =
    'flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors text-sidebar-foreground';

  if (isComingSoon) {
    return (
      <li>
        <div
          className={cn(rowClasses, 'opacity-60 cursor-not-allowed select-none')}
          aria-disabled="true"
        >
          <span className="flex-1 truncate" title={tool.name}>
            {tool.name}
          </span>
          <SoonBadge />
        </div>
      </li>
    );
  }

  return (
    <li>
      <NavLink
        to={`/tools/${categorySlug}/${tool.slug}`}
        className={({ isActive }) =>
          cn(
            rowClasses,
            isActive
              ? 'bg-sidebar-accent text-sidebar-accent-foreground font-medium'
              : 'hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
          )
        }
      >
        <span className="flex-1 truncate" title={tool.name}>
          {tool.name}
        </span>
        {isPro ? <ProBadge /> : null}
      </NavLink>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Shared chrome bits.
// ---------------------------------------------------------------------------

function GroupHeader({ title, i18nKey }: { title: string; i18nKey: string }) {
  const { t } = useTranslation(['nav']);
  return (
    <div className="px-2 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/60 mb-1">
      {t(`nav:${i18nKey}`, { defaultValue: title })}
    </div>
  );
}

function ProBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <span
      aria-label={t('nav:badge.pro_tool')}
      className="inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-900/40 dark:text-amber-200"
    >
      {t('nav:badge.pro')}
    </span>
  );
}

function EmptyCategoryHint() {
  const { t } = useTranslation(['nav']);
  return (
    <p className="pl-8 pr-2 py-1.5 text-xs text-sidebar-foreground/60">
      {t('nav:tools.empty_category')}
    </p>
  );
}

function SoonBadge() {
  const { t } = useTranslation(['nav']);
  return (
    <span
      aria-label={t('nav:badge.coming_soon', { defaultValue: 'Coming soon' })}
      className="inline-flex items-center rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
    >
      {t('nav:badge.coming_soon_short', { defaultValue: 'Soon' })}
    </span>
  );
}
