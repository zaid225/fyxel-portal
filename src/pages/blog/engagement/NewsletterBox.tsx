// NewsletterBox (Track C2) — double-opt-in subscribe box for the blog reader +
// index footer. Email → POST /api/blog/newsletter/subscribe → "check your
// inbox" confirmation (sonner toast + inline state). Feature-detects a missing
// backend (BlogEngagementUnavailableError) and hides itself entirely.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Loader2, Mail } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { useNewsletterSubscribe, BlogEngagementUnavailableError } from './useBlogEngagement';
import { BlogEngagementError } from './blog-engagement-api';

// Pragmatic email shape check (mirrors the backend's tolerant validator).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface NewsletterBoxProps {
  /** 'card' = bordered block (post reader); 'inline' = compact footer form. */
  variant?: 'card' | 'inline';
  className?: string;
}

export function NewsletterBox({ variant = 'card', className }: NewsletterBoxProps) {
  const { t } = useTranslation(['blog-community', 'errors']);
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const subscribe = useNewsletterSubscribe();

  if (hidden) return null;

  const emailValid = EMAIL_RE.test(email.trim());
  const showError = touched && email.trim().length > 0 && !emailValid;

  function submit() {
    setTouched(true);
    if (!emailValid || subscribe.isPending) return;
    subscribe.mutate(
      { email: email.trim() },
      {
        onSuccess: () => {
          setSubscribed(true);
          toast.success(
            t('blog-community:newsletter.success_toast', {
              defaultValue: 'Almost there — check your inbox to confirm your subscription.',
            }),
          );
        },
        onError: (err) => {
          if (err instanceof BlogEngagementUnavailableError) {
            setHidden(true);
            return;
          }
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:newsletter.error', {
                defaultValue: "Couldn't subscribe right now — please try again.",
              }),
            }),
          );
        },
      },
    );
  }

  if (subscribed) {
    return (
      <div
        className={cn(
          variant === 'card' ? 'rounded-xl border bg-muted/30 p-6' : 'py-1',
          'flex items-center gap-2 text-sm',
          className,
        )}
        data-testid="blog-newsletter-success"
      >
        <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden="true" />
        <span className="font-medium">
          {t('blog-community:newsletter.success_inline', { defaultValue: 'Check your inbox to confirm.' })}
        </span>
      </div>
    );
  }

  const form = (
    <form
      className={cn('flex flex-col gap-2 sm:flex-row sm:items-start', variant === 'card' && 'mt-4')}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
      data-testid="blog-newsletter-form"
    >
      <div className="flex-1 space-y-1">
        <Label htmlFor={`newsletter-email-${variant}`} className="sr-only">
          {t('blog-community:newsletter.email_label', { defaultValue: 'Email address' })}
        </Label>
        <Input
          id={`newsletter-email-${variant}`}
          type="email"
          autoComplete="email"
          // RFC 5321 caps an email address at 254 chars — bound the field so a
          // paste can't push an absurd value at the tolerant client validator.
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setTouched(true)}
          placeholder={t('blog-community:newsletter.email_placeholder', { defaultValue: 'you@example.com' })}
          aria-invalid={showError}
          disabled={subscribe.isPending}
          data-testid="blog-newsletter-email"
        />
        {showError ? (
          <p className="text-xs font-medium text-destructive" role="alert" data-testid="blog-newsletter-error">
            {t('blog-community:newsletter.validation_email', { defaultValue: 'Enter a valid email address.' })}
          </p>
        ) : null}
      </div>
      <Button type="submit" disabled={subscribe.isPending} className="gap-2" data-testid="blog-newsletter-submit">
        {subscribe.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Mail className="h-4 w-4" aria-hidden="true" />
        )}
        {subscribe.isPending
          ? t('blog-community:newsletter.submitting', { defaultValue: 'Subscribing…' })
          : t('blog-community:newsletter.submit', { defaultValue: 'Subscribe' })}
      </Button>
    </form>
  );

  if (variant === 'inline') {
    return <div className={className}>{form}</div>;
  }

  return (
    <div className={cn('rounded-xl border bg-muted/30 p-6', className)} data-testid="blog-newsletter">
      <h2 className="text-base font-semibold tracking-tight">
        {t('blog-community:newsletter.heading', { defaultValue: 'Get new posts in your inbox' })}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t('blog-community:newsletter.description', {
          defaultValue: 'Occasional emails when we publish something new. Unsubscribe anytime.',
        })}
      </p>
      {form}
    </div>
  );
}
