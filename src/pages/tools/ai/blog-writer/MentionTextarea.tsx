// MentionTextarea (P2-B) — a Textarea with @mention autocomplete. On typing an
// `@handle` token, a shadcn Popover + Command surface matching usernames from a
// feature-detected author search; picking one inserts `@username`. NEVER a
// native <datalist>/dropdown.
//
// Degradation: the username search is NOT part of the frozen Pillar-2 contract,
// so a missing endpoint (BlogApiUnavailableError) sticky-disables the popover —
// the field stays a plain Markdown textarea and `@handle` text is verified +
// linked server-side at publish. Selection keeps focus in the textarea
// (onMouseDown preventDefault) so the caret never jumps.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Command, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { BlogApiUnavailableError, searchBlogAuthors, type BlogAuthorSuggestion } from './blog-api';

/** The active @token immediately before the caret, if any. */
interface MentionToken {
  /** Index of the '@' in `value`. */
  start: number;
  /** The chars typed after '@' (may be empty just after typing '@'). */
  query: string;
}

/**
 * Find the @mention token the caret sits inside. Excludes emails (the char
 * before '@' must not be a username char) and stops at whitespace.
 */
export function detectMentionToken(value: string, caret: number): MentionToken | null {
  const before = value.slice(0, caret);
  const m = before.match(/@([a-z0-9_]{0,20})$/i);
  if (!m) return null;
  const start = before.length - m[0].length;
  if (start > 0 && /[a-z0-9_]/i.test(before[start - 1] ?? '')) return null; // email local-part
  return { start, query: m[1] ?? '' };
}

export interface MentionTextareaProps {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  rows?: number;
  maxLength?: number;
  placeholder?: string;
  className?: string;
  'data-testid'?: string;
  'aria-label'?: string;
}

export function MentionTextarea({
  value,
  onChange,
  id,
  rows = 6,
  maxLength,
  placeholder,
  className,
  'data-testid': dataTestId,
  'aria-label': ariaLabel,
}: MentionTextareaProps) {
  const { t } = useTranslation('tools');
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [token, setToken] = useState<MentionToken | null>(null);
  const [results, setResults] = useState<BlogAuthorSuggestion[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  // Sticky: once the search endpoint feature-detects as missing, never re-open.
  const [searchDisabled, setSearchDisabled] = useState(false);
  const pendingCaretRef = useRef<number | null>(null);

  const open = token !== null && !searchDisabled && results.length > 0;

  // Restore the caret after a programmatic value change (insert).
  useEffect(() => {
    if (pendingCaretRef.current !== null && textareaRef.current) {
      const pos = pendingCaretRef.current;
      pendingCaretRef.current = null;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(pos, pos);
    }
  }, [value]);

  const syncToken = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    const caret = el.selectionStart ?? el.value.length;
    setToken(detectMentionToken(el.value, caret));
  }, []);

  // Debounced author search whenever the active query changes.
  useEffect(() => {
    if (searchDisabled || token === null || token.query.length < 1) {
      setResults([]);
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      searchBlogAuthors(token.query)
        .then((r) => {
          if (stale) return;
          setResults(r);
          setActiveIndex(0);
        })
        .catch((e) => {
          if (stale) return;
          if (e instanceof BlogApiUnavailableError) {
            setSearchDisabled(true);
            setToken(null);
          }
          setResults([]);
        });
    }, 150);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [token, searchDisabled]);

  const insert = useCallback(
    (username: string) => {
      const el = textareaRef.current;
      const tk = token;
      if (!el || !tk) return;
      const caret = el.selectionStart ?? tk.start + 1 + tk.query.length;
      const next = `${value.slice(0, tk.start)}@${username} ${value.slice(caret)}`;
      pendingCaretRef.current = tk.start + username.length + 2; // '@' + username + ' '
      onChange(next);
      setToken(null);
      setResults([]);
    },
    [onChange, token, value],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      const chosen = results[activeIndex];
      if (chosen) {
        e.preventDefault();
        insert(chosen.username);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setToken(null);
    }
  };

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <Textarea
          ref={textareaRef}
          id={id}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          className={className}
          aria-label={ariaLabel}
          data-testid={dataTestId}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            // Re-derive the token from the just-typed value + caret.
            const caret = e.target.selectionStart ?? e.target.value.length;
            setToken(detectMentionToken(e.target.value, caret));
          }}
          onKeyUp={syncToken}
          onClick={syncToken}
          onKeyDown={onKeyDown}
          onBlur={() => {
            // Let a click on a suggestion (onMouseDown) land before closing.
            window.setTimeout(() => setToken(null), 120);
          }}
        />
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="w-64 p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
        data-testid="blog-mention-popover"
      >
        <Command shouldFilter={false}>
          <div className="px-2 py-1.5 text-xs text-muted-foreground">
            {t('blog_writer.mention_hint', { defaultValue: 'Mention an author' })}
          </div>
          <CommandList>
            {results.map((r, idx) => (
              <CommandItem
                key={r.username}
                value={r.username}
                data-selected={idx === activeIndex}
                aria-selected={idx === activeIndex}
                className={cn(idx === activeIndex && 'bg-accent text-accent-foreground')}
                onMouseDown={(e) => {
                  // Keep focus in the textarea so the caret survives.
                  e.preventDefault();
                  insert(r.username);
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                data-testid={`blog-mention-option-${r.username}`}
              >
                <span className="font-medium">@{r.username}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
