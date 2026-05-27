// `cn` helper (T-25).
//
// Adapted from sketch-portal/src/lib/utils.ts. Only the cn function was
// kept — the source file re-exports Razorpay loader + sketch-product
// subject helpers + redirect validators which we do not reuse
// (reuse-map risks #3 / #5).

import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
