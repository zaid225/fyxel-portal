// LanguagePicker (T-202 / PRD-17 §8.1).
//
// Header language picker — three supported languages rendered as endonyms in
// a dropdown next to the mode toggle. Active language carries a checkmark.
//
// Selection flow:
//   1. `i18n.changeLanguage(lng)` flips the active language; React subscribers
//      re-render synchronously. The Suspense boundary higher in the tree
//      handles any namespace that hasn't been fetched yet (~200ms skeleton).
//   2. `i18next-browser-languagedetector` (T-200) caches the new value to
//      `localStorage['nexvert.lang']` — the canonical anonymous persistence
//      surface.
//   3. `<html lang="...">` attribute is updated so screen readers, search
//      engines, and CSS pseudo-classes pick up the new language.
//
// Out of T-202 scope:
//   * Signed-in user persistence to `user_preferences.language` —
//     PRD-15 / T-227 will fold that call alongside the localStorage write.
//   * PostHog `i18n_language_changed` telemetry — wiring lands when PostHog
//     is initialised (PRD-15 §13 / Phase 4); the picker keeps a single
//     mutation surface so the future event emits in one place.
//   * Chrome conversion to `t()` — completed by T-204. The aria-label reads
//     `common:a11y.language_picker` with the current language's endonym as
//     the `current` interpolation arg. The visible dropdown items remain
//     untranslated by design (endonyms are language self-references and
//     must render in each language's own script — PRD-17 §8.1).
//
// Byte-aligned with `nexvert-admin/src/components/i18n/LanguagePicker.tsx`.
// `lint:i18n` (T-209) will gate cross-repo drift.

import { useEffect } from 'react';
import { Check, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/i18n';

// Endonyms (PRD-17 §8.1) — render each language in its own script, not in English.
const ENDONYMS: Record<SupportedLanguage, string> = {
  'en-US': 'English',
  'es-ES': 'Español',
  'hi-IN': 'हिन्दी',
};

// HTML `lang` attribute uses the base ISO 639-1 tag (no region) for screen
// reader pronunciation hints — PRD-17 §8.2.
const HTML_LANG: Record<SupportedLanguage, string> = {
  'en-US': 'en',
  'es-ES': 'es',
  'hi-IN': 'hi',
};

function isSupported(lng: string): lng is SupportedLanguage {
  return (SUPPORTED_LANGUAGES as readonly string[]).includes(lng);
}

export function LanguagePicker() {
  const { t, i18n } = useTranslation(['common']);
  const current: SupportedLanguage = isSupported(i18n.language)
    ? i18n.language
    : 'en-US';

  useEffect(() => {
    document.documentElement.lang = HTML_LANG[current];
  }, [current]);

  const handleSelect = (lng: SupportedLanguage) => {
    if (lng === current) return;
    void i18n.changeLanguage(lng);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t('common:a11y.language_picker', { current: ENDONYMS[current] })}
        >
          <Globe className="h-5 w-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        {SUPPORTED_LANGUAGES.map((lng) => (
          <DropdownMenuItem
            key={lng}
            onClick={() => handleSelect(lng)}
            className="flex items-center justify-between"
            aria-current={lng === current ? 'true' : undefined}
          >
            <span>{ENDONYMS[lng]}</span>
            {lng === current && <Check className="h-4 w-4" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
