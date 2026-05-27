// Placeholder page (T-42).
//
// Single component used by every page slot in Batch 01 routes that doesn't
// have real content yet. Each slot will be replaced with its own page in
// later batches:
//   - /dashboard          → Batch 03 (admin overview pattern reference)
//   - /tools, /tools/*    → Batch 02 (tool catalog UI)
//   - /settings, /billing → Phase 4

import type { ReactNode } from 'react';

interface PlaceholderProps {
  title: string;
  description?: string;
  /** Optional batch label e.g. "Batch 02" so reviewers know what populates this. */
  upcomingIn?: string;
  children?: ReactNode;
}

export function Placeholder({ title, description, upcomingIn, children }: PlaceholderProps) {
  return (
    <div className="max-w-3xl mx-auto py-16 text-center">
      <h1 className="text-2xl md:text-3xl font-semibold tracking-tight mb-2">{title}</h1>
      {description && <p className="text-muted-foreground mb-4">{description}</p>}
      {upcomingIn && (
        <p className="inline-flex items-center rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
          Coming in {upcomingIn}
        </p>
      )}
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
