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

export const signupSchema = z
  .object({
    firstName: nameField,
    lastName: nameField,
    email: emailField,
    password: passwordField,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });
export type SignupFormData = z.infer<typeof signupSchema>;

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
