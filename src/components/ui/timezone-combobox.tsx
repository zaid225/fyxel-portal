// TimezoneCombobox (PRD-10 §6.2 — timezone field).
//
// A searchable single-select over the full IANA zone catalogue (~400 zones),
// which is far too long for a plain <Select>. The repo has no `cmdk`/Command
// primitive, so this is composed from the existing Radix Popover + a filtered
// option list with keyboard navigation.
//
// Controlled: pass `value` (raw IANA id, e.g. "America/New_York") and
// `onChange`. The display label adds the current UTC offset for scannability
// but the value emitted/stored is always the raw id (what the backend
// validates and persists).
//
// Designed to drop into a RHF <FormField> render: wire `value`/`onChange`/
// `onBlur` from `field`, and `id`/`aria-describedby`/`invalid` from the
// surrounding <FormControl>/<FormItem>.

import * as React from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  getSupportedTimezones,
  formatTimezoneLabel,
} from '@/utils/timezone';

interface TimezoneOption {
  tz: string;
  label: string;
  /** Lower-cased haystack for matching (id + offset label). */
  search: string;
}

export interface TimezoneComboboxProps {
  value: string;
  onChange: (tz: string) => void;
  onBlur?: () => void;
  id?: string;
  disabled?: boolean;
  /** Renders the destructive border when the field is in an error state. */
  invalid?: boolean;
  'aria-describedby'?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
}

export function TimezoneCombobox({
  value,
  onChange,
  onBlur,
  id,
  disabled,
  invalid,
  'aria-describedby': ariaDescribedBy,
  placeholder = 'Select a timezone',
  searchPlaceholder = 'Search timezones…',
  emptyText = 'No timezone found.',
}: TimezoneComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [activeIndex, setActiveIndex] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement>(null);

  // Catalogue is stable for the session — build labels once.
  const options = React.useMemo<TimezoneOption[]>(() => {
    return getSupportedTimezones().map((tz) => {
      const label = formatTimezoneLabel(tz);
      return { tz, label, search: `${tz} ${label}`.toLowerCase() };
    });
  }, []);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.search.includes(q));
  }, [options, query]);

  // Keep the active row in range whenever the filtered set changes.
  React.useEffect(() => {
    setActiveIndex((i) => (filtered.length === 0 ? 0 : Math.min(i, filtered.length - 1)));
  }, [filtered]);

  const triggerLabel = value ? formatTimezoneLabel(value) : placeholder;

  const commit = (tz: string) => {
    onChange(tz);
    setOpen(false);
    setQuery('');
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      // Position the active row on the current value when opening.
      setQuery('');
      const idx = filtered.findIndex((o) => o.tz === value);
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      onBlur?.();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const opt = filtered[activeIndex];
      if (opt) commit(opt.tz);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  // Scroll the active option into view as the user navigates.
  React.useEffect(() => {
    if (!open || !listRef.current) return;
    const node = listRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          id={id}
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-describedby={ariaDescribedBy}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          className={cn(
            'w-full justify-between font-normal',
            !value && 'text-muted-foreground',
            invalid && 'border-destructive',
          )}
          data-testid="timezone-combobox-trigger"
        >
          <span className="truncate">{triggerLabel}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[--radix-popover-trigger-width] p-0"
        align="start"
      >
        <div className="flex items-center border-b px-3">
          <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-10 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            data-testid="timezone-combobox-search"
          />
        </div>
        <div
          ref={listRef}
          role="listbox"
          aria-label={placeholder}
          className="max-h-64 overflow-y-auto p-1"
          data-testid="timezone-combobox-list"
        >
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            filtered.map((opt, index) => {
              const selected = opt.tz === value;
              const active = index === activeIndex;
              return (
                <button
                  key={opt.tz}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  data-index={index}
                  onClick={() => commit(opt.tz)}
                  onMouseEnter={() => setActiveIndex(index)}
                  className={cn(
                    'flex w-full items-center rounded-sm px-2 py-1.5 text-left text-sm outline-none',
                    active && 'bg-accent text-accent-foreground',
                  )}
                >
                  <Check
                    className={cn('mr-2 h-4 w-4 shrink-0', selected ? 'opacity-100' : 'opacity-0')}
                    aria-hidden="true"
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
