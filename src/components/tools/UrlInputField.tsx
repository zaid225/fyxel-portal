// Single URL field for the proxy-backed tools (seo.http_header_viewer,
// seo.redirect_checker, seo.page_size_checker, seo.website_analyzer, …).
// Shaped like the shadcn `form.tsx` primitives (FormItem/FormLabel/
// FormControl/FormMessage) but decoupled from RHF context — these pages own
// a plain `value`/`onChange` pair (often via `useToolTextForm`'s controlled
// wiring) rather than a `<FormField>`-registered field, so the markup is
// reproduced directly rather than nesting inside a `<Form>` provider.

import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { URL_MAX } from '@/lib/schemas/tool-input';
import { cn } from '@/lib/utils';

const VALIDATION_DEFAULTS: Record<string, string> = {
  required: 'Enter something to run this tool.',
  invalid_url: "That doesn't look like a valid URL.",
  url_too_long: 'URL is too long — keep it under {max} characters.',
};

export interface UrlInputFieldProps {
  id: string;
  /** i18n key for the field label. */
  labelKey: string;
  /** `useTranslation` namespace for `labelKey`. Defaults to 'tools'. */
  namespace?: string;
  value: string;
  onChange: (v: string) => void;
  /** zod message KEY SUFFIX (e.g. 'required' | 'invalid_url' | 'url_too_long'), or undefined when valid. */
  errorKey?: string;
  testid?: string;
  /** May be an already-i18n-resolved string passed by the caller. */
  placeholder?: string;
}

export function UrlInputField({
  id, labelKey, namespace = 'tools', value, onChange, errorKey, testid, placeholder,
}: UrlInputFieldProps) {
  const { t } = useTranslation(namespace);
  const hasError = Boolean(errorKey);
  const messageId = `${id}-form-item-message`;

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={cn(hasError && 'text-destructive')}>
        {t(labelKey)}
      </Label>
      <Input
        id={id}
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-invalid={hasError || undefined}
        aria-describedby={hasError ? messageId : undefined}
        data-testid={testid}
      />
      {hasError ? (
        <p
          id={messageId}
          role="alert"
          className="text-[0.8rem] font-medium text-destructive"
          data-testid={testid ? `${testid}-error` : undefined}
        >
          {t(`shell.validation_${errorKey}`, {
            defaultValue: VALIDATION_DEFAULTS[errorKey as string] ?? 'Invalid input.',
            max: URL_MAX,
          })}
        </p>
      ) : null}
    </div>
  );
}
