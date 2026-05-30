// Zod schemas for Nexvert auth forms.
//
// Shared across Login / Signup / ForgotPassword / ResetPassword.
// Password rules live in lib/validation.ts so the schema and the live
// strength meter stay in sync.

import { z } from 'zod';
import { PASSWORD_MIN_LENGTH, evaluatePassword } from '@/lib/validation';

const emailField = z
  .string()
  .min(1, 'Email is required')
  .email('Enter a valid email address');

const passwordField = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((v) => evaluatePassword(v).meetsMinimum, {
    message: 'Use a mix of upper and lower case, numbers, or symbols',
  });

const nameField = z
  .string()
  .min(1, 'Required')
  .max(50, 'Too long')
  .regex(/^[\p{L}\p{M}'\- ]+$/u, 'Only letters, spaces, hyphens, and apostrophes');

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required'),
});
export type LoginFormData = z.infer<typeof loginSchema>;

// Free-form company / organization name — stored on `users.company_name`
// (varchar(200) per backend schema). Optional at signup. Consumers (the
// signup form) trim + null-coalesce before sending. No transform here so
// the RHF form's input + output types stay aligned (avoids SignupFormData
// drift between `z.input` and `z.output`).
const companyField = z
  .string()
  .max(200, 'Organization name is too long')
  .optional();

export const signupSchema = z
  .object({
    firstName: nameField,
    lastName: nameField,
    company: companyField,
    email: emailField,
    password: passwordField,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type SignupFormData = z.infer<typeof signupSchema>;

// /register form (AUTH-INIT-05).
//
// Sibling to `signupSchema`. Diverges in two ways:
//   - `organizationName` is REQUIRED (vs. signup's optional `company`)
//     because the /register → /verify-email → /api/users/initialize flow
//     forwards organizationName into the worker's user-provisioning call
//     where it lands on `users.company_name` with NOT NULL semantics at
//     v1. We keep it free-form (no slug coercion, no uniqueness check);
//     the backend resolves duplicates as additional `user_organizations`
//     rows pointing at the existing org.
//   - No `confirmPassword` field. The /register page exists as a thin
//     gateway into the /verify-email OTP step; password mistakes are
//     caught at the next sign-in attempt and surface via Clerk's
//     `form_password_incorrect` error. Skipping confirmPassword keeps
//     the form short for the high-intent visitor coming off a marketing
//     landing page (`captureAttributionFromUrl` runs on mount).
//
// The `agreeToTerms` checkbox MUST be true. Zod's `.refine` produces a
// field-level error on the checkbox label so the user sees a single
// inline "Please accept the Terms" hint instead of a generic form error.
const termsField = z.boolean().refine((v) => v === true, {
  message: 'Please accept the Terms of Service and Privacy Policy',
});

// organizationName: free-form, max 200 chars (matches users.company_name).
// Trim happens at the page boundary so the schema sees a real value.
const organizationNameField = z
  .string()
  .min(1, 'Organization name is required')
  .max(200, 'Organization name is too long');

export const registerSchema = z.object({
  firstName: nameField,
  lastName: nameField,
  organizationName: organizationNameField,
  email: emailField,
  password: passwordField,
  agreeToTerms: termsField,
});
export type RegisterFormData = z.infer<typeof registerSchema>;

export const otpSchema = z.object({
  code: z
    .string()
    .min(6, 'Enter the 6-digit code')
    .max(6, 'Code must be 6 digits')
    .regex(/^\d{6}$/, 'Code must be 6 digits'),
});
export type OtpFormData = z.infer<typeof otpSchema>;

export const forgotPasswordSchema = z.object({
  email: emailField,
});
export type ForgotPasswordFormData = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    code: z.string().min(6, 'Enter the 6-digit code').max(6),
    password: passwordField,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type ResetPasswordFormData = z.infer<typeof resetPasswordSchema>;

// Change password from /settings/account?tab=security (PRD-15 §7.2).
// Two zod schemas — one for "change" (has currentPassword) and one for
// "set" (social-only accounts, no currentPassword). The component picks
// the right resolver based on `clerkUser.passwordEnabled`.
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: passwordField,
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from current',
    path: ['newPassword'],
  });
export type ChangePasswordFormData = z.infer<typeof changePasswordSchema>;

export const setPasswordSchema = z
  .object({
    newPassword: passwordField,
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type SetPasswordFormData = z.infer<typeof setPasswordSchema>;
