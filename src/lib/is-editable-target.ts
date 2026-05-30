// Shared guard used by keyboard-shortcut handlers (`/`, `⌘K`) to avoid
// hijacking keystrokes while the user is typing in a field. Extracted from
// the sidebar SearchInput so the sidebar and the header global search share
// one definition (DRY).

export function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable);
}
