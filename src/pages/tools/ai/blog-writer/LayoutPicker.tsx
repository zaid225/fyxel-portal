// LayoutPicker (P3-B) — the frozen 12 layout templates as CSS-drawn thumbnails.
//
//   • Free (3): classic, minimal, editorial — always selectable.
//   • Pro (9): locked when the signed-in user isn't on a paid plan. A locked
//     card is non-selectable and explains itself via a shadcn Tooltip + an
//     upgrade link (never a native alert; gating is UX only — the server
//     re-checks the plan at publish and is authoritative).
//
// Controlled: `value` + `onChange`. `isProUnlocked` comes from the caller's
// plan feature-detection (usePlan). All display strings via t('blog_writer.*').

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, Lock } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { BLOG_LAYOUTS, type BlogLayout } from '@/lib/themes/blog-layout-registry';
import { LayoutThumbnail } from './LayoutThumbnail';

interface LayoutCardProps {
  layout: BlogLayout;
  selected: boolean;
  locked: boolean;
  onSelect: (id: string) => void;
}

function LayoutCard({ layout, selected, locked, onSelect }: LayoutCardProps) {
  const { t } = useTranslation('tools');
  const name = t(`blog_writer.${layout.nameKey}`, { defaultValue: layout.defaultName });
  const desc = t(`blog_writer.${layout.descKey}`, { defaultValue: layout.defaultDesc });

  const card = (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={locked}
      disabled={locked}
      onClick={() => (locked ? undefined : onSelect(layout.id))}
      data-testid={`blog-layout-card-${layout.id}`}
      data-selected={selected ? 'true' : 'false'}
      data-locked={locked ? 'true' : 'false'}
      className={cn(
        'relative flex flex-col gap-2 rounded-lg border p-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-primary ring-2 ring-primary' : 'border-border hover:border-primary/50',
        locked && 'cursor-not-allowed opacity-60',
      )}
    >
      <LayoutThumbnail id={layout.id} />
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-medium">{name}</span>
        {selected ? (
          <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        ) : locked ? (
          <Lock className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : null}
      </div>
      <div className="flex items-center gap-1.5">
        <Badge variant={layout.tier === 'pro' ? 'default' : 'secondary'} className="h-4 px-1.5 text-[10px]">
          {layout.tier === 'pro'
            ? t('blog_writer.layout_pro_badge', { defaultValue: 'Pro' })
            : t('blog_writer.layout_free_badge', { defaultValue: 'Free' })}
        </Badge>
        <span className="truncate text-[10px] text-muted-foreground">{desc}</span>
      </div>
    </button>
  );

  if (!locked) return card;

  // Locked pro layout: tooltip with an upgrade hint + link. The trigger wraps a
  // span (the button is disabled, so it can't receive hover/focus itself).
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="block" tabIndex={0} data-testid={`blog-layout-locked-${layout.id}`}>
          {card}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-56 text-center">
        <p className="text-xs">
          {t('blog_writer.layout_locked_hint', {
            name,
            defaultValue: '{name} is a Pro layout. Upgrade to publish with it.',
          })}
        </p>
        <Link
          to="/pricing"
          className="mt-1 inline-block text-xs font-medium text-primary underline underline-offset-2"
          data-testid={`blog-layout-upgrade-${layout.id}`}
        >
          {t('blog_writer.layout_upgrade_cta', { defaultValue: 'See Pro plans' })}
        </Link>
      </TooltipContent>
    </Tooltip>
  );
}

export interface LayoutPickerProps {
  value: string;
  isProUnlocked: boolean;
  onChange: (layoutId: string) => void;
}

export function LayoutPicker({ value, isProUnlocked, onChange }: LayoutPickerProps) {
  const { t } = useTranslation('tools');
  return (
    <TooltipProvider delayDuration={150}>
      <div
        role="radiogroup"
        aria-label={t('blog_writer.layout_grid_label', { defaultValue: 'Layouts' })}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
        data-testid="blog-layout-picker"
      >
        {BLOG_LAYOUTS.map((layout) => (
          <LayoutCard
            key={layout.id}
            layout={layout}
            selected={value === layout.id}
            locked={layout.tier === 'pro' && !isProUnlocked}
            onSelect={onChange}
          />
        ))}
      </div>
    </TooltipProvider>
  );
}
