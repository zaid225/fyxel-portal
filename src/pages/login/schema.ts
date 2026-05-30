// Login page schema (AUTH-INIT-07).
//
// Colocated re-export of the shared loginSchema so the page can import
// from `./schema` without reaching across to `lib/schemas/auth.ts`. The
// canonical definition lives in `lib/schemas/auth.ts` because Signup /
// ForgotPassword / ResetPassword reuse the email + password field
// validators. Keep this file as a re-export — DO NOT redefine the schema
// here (drift between this and `lib/schemas/auth.ts` would silently
// disagree with the password validation in Signup).

export { loginSchema, type LoginFormData } from '@/lib/schemas/auth';
