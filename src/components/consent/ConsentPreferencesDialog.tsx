// ConsentPreferencesDialog (T-402 — PRD-19 §4.3 "Customize" + §9
// `mounted-customize` FSM state).
//
// A proper shadcn Dialog (Radix — focus trap + escape handling + aria-modal
// built in). Renders one row per consent category with a name + description
// and an accessible toggle. Essential is always-on and its toggle is
// disabled (PRD-19 §4.1). Save commits the choice; Cancel/Escape discards.
//
// i18n: every string flows through t('consent.*') per portal CLAUDE.md.

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  CONSENT_CATEGORIES,
  type ConsentCategory,
  type ConsentChoice,
} from '@/stores/consentStore';

interface ConsentPreferencesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Current grants used to seed the form when the dialog opens. */
  value: ConsentChoice;
  /** Commit a granular choice. */
  onSave: (choice: ConsentChoice) => void;
}

/** A single category row: name + description + accessible toggle. */
function CategoryRow({
  category,
  checked,
  disabled,
  onCheckedChange,
}: {
  category: ConsentCategory | 'essential';
  checked: boolean;
  disabled?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}) {
  const { t } = useTranslation('consent');
  const switchId = `consent-toggle-${category}`;
  const descId = `consent-desc-${category}`;
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={switchId} className="text-sm font-medium text-foreground">
          {t(`categories.${category}.name`)}
        </label>
        <p id={descId} className="mt-1 text-sm text-muted-foreground">
          {t(`categories.${category}.description`)}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-0.5">
        {disabled && (
          <span className="text-xs font-medium text-muted-foreground" aria-hidden="true">
            {t('categories.essential.alwaysOn')}
          </span>
        )}
        <Switch
          id={switchId}
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
          aria-describedby={descId}
          aria-label={t('a11y.toggle', { category: t(`categories.${category}.name`) })}
        />
      </div>
    </div>
  );
}

export function ConsentPreferencesDialog({
  open,
  onOpenChange,
  value,
  onSave,
}: ConsentPreferencesDialogProps) {
  const { t } = useTranslation('consent');
  const [draft, setDraft] = useState<ConsentChoice>(value);

  // Re-seed the form from the authoritative value every time the dialog
  // opens, so a Cancel followed by a re-open never shows stale edits.
  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  const setCategory = (cat: ConsentCategory, checked: boolean) =>
    setDraft((prev) => ({ ...prev, [cat]: checked }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('dialog.title')}</DialogTitle>
          <DialogDescription>{t('dialog.description')}</DialogDescription>
        </DialogHeader>

        <div className="divide-y divide-border">
          {/* Essential — always on, toggle disabled (PRD-19 §4.1). */}
          <CategoryRow category="essential" checked disabled />
          {CONSENT_CATEGORIES.map((cat) => (
            <CategoryRow
              key={cat}
              category={cat}
              checked={draft[cat]}
              onCheckedChange={(checked) => setCategory(cat, checked)}
            />
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('dialog.cancel')}
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            {t('dialog.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
