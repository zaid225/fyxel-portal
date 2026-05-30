// Sidebar — public entry (sidebar PRD gap-closure rewrite).
//
// The implementation now lives under `./sidebar/` (one file per concern:
// container, static groups, tools accordion, search, badges, etc.). This
// module stays as the stable import path that Layout.tsx already uses, so
// nothing downstream has to change.

export { Sidebar } from './sidebar';
