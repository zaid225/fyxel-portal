// Sidebar — public entry (sidebar PRD gap-closure rewrite).
//
// The implementation now lives under `./sidebar/` (one file per concern:
// container, static groups, tools accordion, search, badges, etc.). This
// module stays as the stable import path that Layout.tsx already uses, so
// nothing downstream has to change.

// Import the directory index explicitly ('./sidebar/index' rather than
// './sidebar') so a case-insensitive filesystem can't resolve './sidebar' back
// to this same file (Sidebar.tsx) and create a self-referencing re-export.
export { Sidebar } from './sidebar/index';
