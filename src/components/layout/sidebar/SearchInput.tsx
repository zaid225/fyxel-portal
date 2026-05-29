// SearchInput (sidebar PRD §6.3).
//
// Controlled search box for the Tools section:
//   - Leading Search icon (decorative).
//   - Trailing X clear button, shown only when there's a value.
//   - Global `/` shortcut focuses the input — ignored while typing in
//     another input / textarea / contenteditable, and listener is cleaned
//     up on unmount.

import { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { isEditableTarget } from '@/lib/is-editable-target';
import { EASE } from './styles';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchInput({ value, onChange }: SearchInputProps) {
  const { t } = useTranslation(['nav']);
  const inputRef = useRef<HTMLInputElement>(null);

  // `/` focuses search from anywhere — unless the user is already typing.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableTarget(e.target)) return;
      e.preventDefault();
      inputRef.current?.focus();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const hasValue = value.length > 0;

  return (
    <div className="relative">
      <Search
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/50"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        inputMode="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && hasValue) {
            e.preventDefault();
            onChange('');
          }
        }}
        placeholder={t('nav:header.search_placeholder', { defaultValue: 'Search tools' })}
        aria-label={t('nav:header.search_placeholder', { defaultValue: 'Search tools' })}
        className={cn(
          'h-9 w-full rounded-md border border-sidebar-border bg-sidebar pl-8 pr-8 text-sm',
          'text-sidebar-foreground placeholder:text-sidebar-foreground/50',
          'transition-colors duration-150',
          EASE,
          'motion-reduce:transition-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          // Hide the native search-cancel button; we render our own X.
          '[&::-webkit-search-cancel-button]:appearance-none',
        )}
      />
      {hasValue ? (
        <button
          type="button"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label={t('common:actions.clear', { defaultValue: 'Clear' })}
          className={cn(
            'absolute right-1.5 top-1/2 -translate-y-1/2 grid h-6 w-6 place-items-center rounded',
            'text-sidebar-foreground/60 hover:text-sidebar-foreground hover:bg-sidebar-accent/60',
            'transition-[color,background-color,transform] duration-150 active:scale-[0.9]',
            EASE,
            'motion-reduce:transition-none',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          )}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
