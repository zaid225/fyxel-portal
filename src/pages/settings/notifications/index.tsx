// /settings/notifications page — portal slice of T-400 (PRD-17 §6).
//
// Surface owned by this page (today):
//   - Email category preferences: transactional, system_alert (locked-on,
//     legal/security), marketing, digest (toggleable).
//   - Wired to GET/PUT /api/me/email-preferences via
//     hooks/useEmailPreferences.ts. Pre-T-400-backend window: queryFn
//     swallows 404 and renders LEGAL_DEFAULTS; mutation surfaces a
//     friendly "backend rollout pending" banner if PUT 404s.
//
// Out of scope for the T-400 portal slice (will land later):
//   - In-app notification preferences (PRD-23 — gated on
//     `SHOW_NOTIFICATIONS = false` in UserMenuItems / MobileUserMenu).
//     When PRD-23 lands, the SAME route will gain a tabbed layout —
//     "Email" (this page's content) and "In-app" — and the
//     `SHOW_NOTIFICATIONS` flag flips true to enable the menu link.
//   - Per-template fine-grained opt-outs (e.g. "renewal reminders" vs
//     "billing receipts" within `transactional`). PRD-17 §5 holds 21
//     templates but §6 collapses them into four categories on purpose;
//     finer-grained opt-out is post-MVP.
//   - i18n: no `settings.notifications` namespace exists yet. The page
//     ships with hardcoded English strings matching the rest of
//     `/settings/*` (Profile.tsx, Account.tsx). Namespace authoring will
//     follow the T-200 chained UI pass.
//
// Routing classification (matches /settings/profile, PRD-13 §6):
//   - **Protected** — signed-in only. Wired in App.tsx.
//   - **NOT VerifiedEmailGated** — managing email preferences must remain
//     reachable for unverified users (the same posture as
//     /settings/account allowing email verification itself).
//
// Test-ids: `notifications-page`, `notifications-card`,
// `notifications-row-{category}`, `notifications-save-button`,
// `notifications-error-banner`. Stable for e2e selectors that land with
// the rest of the T-400 PR (admin + backend halves).

import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  LEGAL_DEFAULTS,
  useEmailPreferences,
  useUpdateEmailPreferences,
  type EmailPreferences,
} from '@/hooks/useEmailPreferences';

type CategoryKey = keyof EmailPreferences;

interface CategoryDef {
  key: CategoryKey;
  title: string;
  description: string;
  /**
   * Legal-floor categories (transactional + system_alert) cannot be
   * disabled by the user per PRD-17 §6 — the Switch renders locked-on
   * and an explanatory chip describes why.
   */
  locked: boolean;
  lockedReason?: string;
}

const CATEGORIES: ReadonlyArray<CategoryDef> = [
  {
    key: 'transactional',
    title: 'Transactional',
    description:
      'Account actions you triggered — welcome, password reset, billing receipts, invitation acceptance. Required.',
    locked: true,
    lockedReason: 'Required by law to confirm account actions you triggered.',
  },
  {
    key: 'system_alert',
    title: 'Security alerts',
    description:
      'New device sign-in, password changes, suspended account, breach notifications. Required for account safety.',
    locked: true,
    lockedReason: 'Required to keep your account secure.',
  },
  {
    key: 'marketing',
    title: 'Marketing & product updates',
    description:
      'New features, tool launches, occasional promotions. Unsubscribe any time.',
    locked: false,
  },
  {
    key: 'digest',
    title: 'Weekly digest',
    description:
      'A Sunday-morning summary of your activity, suggested tools, and saved drafts.',
    locked: false,
  },
];

export default function NotificationsSettings() {
  const query = useEmailPreferences();
  const mutation = useUpdateEmailPreferences();

  // Local form state. Seeded once from the query, then user-controlled
  // until "Save changes" fires the mutation. The `formKey` reset hook
  // re-syncs when the upstream cache value changes (e.g. another tab
  // saved a different set, cross-tab listener flushes cache).
  const [form, setForm] = useState<EmailPreferences>(LEGAL_DEFAULTS);
  const serverPrefs = query.data?.preferences;

  useEffect(() => {
    if (serverPrefs) setForm(serverPrefs);
  }, [serverPrefs]);

  const dirty = useMemo(() => {
    if (!serverPrefs) return false;
    return (
      serverPrefs.marketing !== form.marketing ||
      serverPrefs.digest !== form.digest
    );
  }, [serverPrefs, form]);

  const toggleCategory = (key: CategoryKey, next: boolean) => {
    const def = CATEGORIES.find((c) => c.key === key);
    if (def?.locked) return; // defensive — Switch is `disabled` for locked rows
    setForm((prev) => ({ ...prev, [key]: next }));
  };

  const handleSave = () => {
    mutation.mutate(form, {
      onSuccess: () => {
        toast.success('Email preferences saved.');
      },
      onError: (err) => {
        if (err.status === 404) {
          toast.error(
            "Preferences couldn't be saved — the email service is still rolling out. Please try again shortly.",
          );
          return;
        }
        toast.error(err.message || 'Could not save email preferences.');
      },
    });
  };

  return (
    <div
      className="max-w-3xl mx-auto py-10 px-4 sm:px-6 lg:px-8"
      data-testid="notifications-page"
    >
      <header className="mb-6">
        <h1 className="text-2xl md:text-3xl font-semibold tracking-tight">
          Notifications
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose which emails Nexvert sends you. Transactional and security
          emails can&rsquo;t be disabled — they confirm actions you took and
          help keep your account safe.
        </p>
      </header>

      {query.isLoading ? (
        <Card>
          <CardHeader>
            <CardTitle>Email categories</CardTitle>
            <CardDescription>Loading your preferences&hellip;</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {CATEGORIES.map((c) => (
              <Skeleton key={c.key} className="h-16 w-full rounded-md" />
            ))}
          </CardContent>
        </Card>
      ) : query.isError ? (
        <Card data-testid="notifications-error-banner" role="alert">
          <CardHeader>
            <div className="flex items-start gap-3">
              <AlertTriangle
                className="h-5 w-5 text-destructive shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="flex-1">
                <CardTitle>Couldn&rsquo;t load your preferences</CardTitle>
                <CardDescription className="mt-1">
                  {query.error instanceof ApiError
                    ? query.error.message
                    : 'Network error — check your connection and try again.'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Button
              onClick={() => void query.refetch()}
              variant="outline"
              disabled={query.isFetching}
            >
              {query.isFetching ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Retrying&hellip;
                </>
              ) : (
                'Retry'
              )}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="notifications-card">
          <CardHeader>
            <CardTitle>Email categories</CardTitle>
            <CardDescription>
              Granular per-category controls. Per PRD-17, transactional and
              security alerts are always on.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border" role="list">
              {CATEGORIES.map((cat) => {
                const checked = form[cat.key];
                const switchId = `notif-switch-${cat.key}`;
                return (
                  <li
                    key={cat.key}
                    className="flex items-start gap-4 py-4 first:pt-0 last:pb-0"
                    data-testid={`notifications-row-${cat.key}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Label htmlFor={switchId} className="text-sm font-medium">
                          {cat.title}
                        </Label>
                        {cat.locked && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground"
                            title={cat.lockedReason}
                          >
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Required
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {cat.description}
                      </p>
                    </div>
                    <div className="shrink-0 pt-1">
                      <Switch
                        id={switchId}
                        checked={checked}
                        disabled={cat.locked || mutation.isPending}
                        onCheckedChange={(next) => toggleCategory(cat.key, next)}
                        aria-label={`Toggle ${cat.title}`}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-6 flex items-center justify-end gap-2">
              {dirty && (
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  You have unsaved changes.
                </span>
              )}
              <Button
                type="button"
                onClick={handleSave}
                disabled={!dirty || mutation.isPending}
                data-testid="notifications-save-button"
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving&hellip;
                  </>
                ) : (
                  'Save changes'
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <p className="mt-6 text-xs text-muted-foreground">
        Want to stop a specific email entirely? Every Nexvert email includes
        a one-click unsubscribe link in its footer.
      </p>
    </div>
  );
}
