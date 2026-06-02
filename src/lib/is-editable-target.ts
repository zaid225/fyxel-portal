// Shared guard used by keyboard-shortcut handlers (`/`, `⌘K`) to avoid
// hijacking keystrokes while the user is typing in a field. Used by the
// header global search (and any future shortcut owners) so they share one
// definition (DRY).

export function isEditableTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(el.isContentEditable);
}
