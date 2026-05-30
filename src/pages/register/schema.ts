// /register page schema (AUTH-INIT-05).
//
// Re-exports the canonical `registerSchema` from `@/lib/schemas/auth` so
// the page can `import from './schema'` without reaching across to the
// shared schemas module. Keep this file as a re-export — DO NOT redefine
// the schema here (drift between this and `lib/schemas/auth.ts` would
// silently disagree with the password validation in Signup / ResetPassword).

export { registerSchema, type RegisterFormData } from '@/lib/schemas/auth';
