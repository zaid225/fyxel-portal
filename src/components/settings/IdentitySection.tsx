// IdentitySection (T-PROF-AUG-02 — custom Identity surface).
//
// Custom, fully-owned replacement for the Clerk `<UserProfile>` widget that
// previously filled the /settings/account?tab=identity panel. No Clerk hosted
// UI is mounted anywhere anymore.
//
// Composition (mirrors what the Clerk Identity panel surfaced):
//   · <AvatarEditor />            — photo upload/remove (already custom)
//   · Name + username form        — firstName / lastName / username via
//                                   `user.update()` (Clerk JS v5, RHF + Zod).
//   · Primary email (read-only)   — display + verified state + a cross-link
//                                   to the Security tab, where adding /
//                                   verifying emails already lives in
//                                   <EmailVerificationSection>. We don't
//                                   duplicate email management here.
//
// Write target: Clerk is the source of truth for identity (CLAUDE.md "Auth
// read order"). `user.update()` writes straight to Clerk and `useUser()`
// re-emits, so the header/avatar chrome updates without a manual refetch.
// Only DIRTY fields are sent — so on a Clerk instance without usernames
// enabled, a user who never touches that field never triggers a username
// write.
//
// i18n: all copy via `t('identity.*')` / reused `t('fields.*')` in the
// `profile` namespace (PRD-19). data-testid markers for E2E.

import { useEffect } from 'react';
import { useUser } from '@clerk/clerk-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { CheckCircle2, Loader2, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarEditor } from '@/components/settings/AvatarEditor';
import { parseClerkError } from '@/lib/clerk-errors';
import { useAnnounce } from '@/lib/accessibility';

const FIRST_NAME_MAX = 100;
const LAST_NAME_MAX = 100;
const USERNAME_MIN = 3;
const USERNAME_MAX = 64;
const USERNAME_RE = /^[a-zA-Z0-9_-]+$/;

/** Where email management actually lives (Security tab). */
const SECURITY_TAB_HREF = '/settings/account?tab=security';

function buildSchema(t: ReturnType<typeof useTranslation>['t']) {
  return z.object({
    firstName: z
      .string()
      .trim()
      .min(1, t('identity.validation.first_name_required'))
      .max(FIRST_NAME_MAX, t('identity.validation.first_name_too_long', { max: FIRST_NAME_MAX })),
    lastName: z
      .string()
      .trim()
      .max(LAST_NAME_MAX, t('identity.validation.last_name_too_long', { max: LAST_NAME_MAX })),
    username: z
      .string()
      .trim()
      .refine((v) => v === '' || v.length >= USERNAME_MIN, {
        message: t('identity.validation.username_too_short', { min: USERNAME_MIN }),
      })
      .refine((v) => v === '' || v.length <= USERNAME_MAX, {
        message: t('identity.validation.username_too_long', { max: USERNAME_MAX }),
      })
      .refine((v) => v === '' || USERNAME_RE.test(v), {
        message: t('identity.validation.username_invalid'),
      }),
  });
}

type IdentityFormData = z.infer<ReturnType<typeof buildSchema>>;

export function IdentitySection() {
  const { isLoaded, user } = useUser();
  const { t } = useTranslation('profile');
  const { announce } = useAnnounce();

  const form = useForm<IdentityFormData>({
    resolver: zodResolver(buildSchema(t)),
    defaultValues: { firstName: '', lastName: '', username: '' },
  });

  // Seed the form once the Clerk user hydrates (and re-seed if it changes
  // underneath us, e.g. after an avatar reload re-emits the resource).
  const seededFirst = user?.firstName ?? '';
  const seededLast = user?.lastName ?? '';
  const seededUsername = user?.username ?? '';
  const { reset } = form;
  useEffect(() => {
    reset({
      firstName: seededFirst,
      lastName: seededLast,
      username: seededUsername,
    });
  }, [reset, seededFirst, seededLast, seededUsername]);

  if (!isLoaded) {
    return (
      <div className="space-y-6" data-testid="identity-section-loading">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!user) return null;

  const primaryEmail = user.primaryEmailAddress?.emailAddress ?? '';
  const emailVerified =
    user.primaryEmailAddress?.verification?.status === 'verified';

  const onSubmit = form.handleSubmit(async (values) => {
    if (!user) return;
    try {
      // Send only dirty fields. firstName/lastName are always safe; username
      // is omitted unless changed so username-disabled instances aren't hit.
      const dirty = form.formState.dirtyFields;
      const payload: Record<string, string> = {};
      if (dirty.firstName) payload.firstName = values.firstName;
      if (dirty.lastName) payload.lastName = values.lastName;
      if (dirty.username) payload.username = values.username;

      if (Object.keys(payload).length === 0) {
        toast.success(t('identity.toasts.saved'));
        return;
      }

      await user.update(payload);
      announce(t('identity.toasts.saved'), 'polite');
      toast.success(t('identity.toasts.saved'));
      // Re-baseline the form so the fields are no longer "dirty".
      form.reset({
        firstName: values.firstName,
        lastName: values.lastName,
        username: values.username,
      });
    } catch (err) {
      const parsed = parseClerkError(err, t('identity.toasts.save_failed'));
      toast.error(parsed.message);
    }
  });

  const saving = form.formState.isSubmitting;

  return (
    <div className="space-y-6" data-testid="identity-section">
      {/* Avatar — already-custom, browser-direct Clerk upload. */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">{t('avatar.heading')}</CardTitle>
        </CardHeader>
        <CardContent>
          <AvatarEditor />
        </CardContent>
      </Card>

      {/* Name + username. */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">
            {t('identity.name_section.heading')}
          </CardTitle>
          <CardDescription>
            {t('identity.name_section.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={onSubmit} className="space-y-4" data-testid="identity-form">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="firstName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('fields.first_name.label')}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder={t('fields.first_name.placeholder')}
                          autoComplete="given-name"
                          data-testid="identity-first-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="lastName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('fields.last_name.label')}</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder={t('fields.last_name.placeholder')}
                          autoComplete="family-name"
                          data-testid="identity-last-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="username"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('identity.username.label')}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t('identity.username.placeholder')}
                        autoComplete="username"
                        data-testid="identity-username"
                      />
                    </FormControl>
                    <FormDescription>
                      {t('identity.username.description')}
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end">
                <Button type="submit" disabled={saving} data-testid="identity-save">
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
                      {t('identity.actions.saving')}
                    </>
                  ) : (
                    t('identity.actions.save')
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      {/* Primary email — read-only; management lives in the Security tab. */}
      <Card className="border-border bg-card">
        <CardHeader>
          <CardTitle className="text-base">{t('identity.email.label')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div
            className="flex flex-wrap items-center gap-2"
            data-testid="identity-primary-email"
          >
            {primaryEmail ? (
              <>
                <span className="font-mono text-sm text-foreground">
                  {primaryEmail}
                </span>
                {emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/5 px-2 py-0.5 text-xs text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3 w-3" aria-hidden />
                    {t('identity.email.verified')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/5 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-3 w-3" aria-hidden />
                    {t('identity.email.unverified')}
                  </span>
                )}
              </>
            ) : (
              <span className="text-sm text-muted-foreground">
                {t('identity.email.none')}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t('identity.email.description')}{' '}
            <Link
              to={SECURITY_TAB_HREF}
              className="font-medium text-primary underline-offset-4 hover:underline"
              data-testid="identity-email-manage-link"
            >
              {t('identity.email.manage_link')}
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export default IdentitySection;
