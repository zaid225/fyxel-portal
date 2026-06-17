// chat-display — pure formatting helpers shared across chat components.

import type { ParticipantListItem } from '@/lib/chatApi';

export interface DisplayUser {
  name: string;
  initials: string;
}

/** Resolve a participant's display name (first+last → email local-part). */
export function participantName(p: ParticipantListItem | undefined, fallback: string): string {
  if (!p) return fallback;
  const full = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
  if (full) return full;
  const local = p.email.split('@')[0];
  return local || fallback;
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

/** Build a userId → DisplayUser map from a participant list. */
export function displayUserMap(
  participants: ParticipantListItem[] | undefined,
  fallback: string,
): Map<string, DisplayUser> {
  const map = new Map<string, DisplayUser>();
  for (const p of participants ?? []) {
    const name = participantName(p, fallback);
    map.set(p.user_id, { name, initials: initialsOf(name) });
  }
  return map;
}

/** Human-readable byte size (used for attachment chips). */
export function formatBytes(bytes: number): { value: string; unit: 'B' | 'KB' | 'MB' } {
  if (bytes < 1024) return { value: String(bytes), unit: 'B' };
  if (bytes < 1024 * 1024) return { value: (bytes / 1024).toFixed(0), unit: 'KB' };
  return { value: (bytes / (1024 * 1024)).toFixed(1), unit: 'MB' };
}

/** Locale-aware short time label for a message timestamp. */
export function formatTime(iso: string, locale: string): string {
  try {
    return new Date(iso).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}
