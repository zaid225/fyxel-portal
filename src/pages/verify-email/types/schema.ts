// Zod schemas for the /verify-email page's user-initialization call
// (AUTH-INIT-06).
//
// Mirrors the request shape declared in
// nexvert-backend/src/routes/users/initialize.ts §40-§72. Keeping these in
// sync at the schema level (rather than only at the TS-type level) means
// a future backend rename surfaces as a runtime validation error during
// the OTP step instead of as a silent NULL in the worker's INSERT.

import { z } from 'zod';

// First-touch UTM attribution. Field names MUST match the worker's
// `attribution` schema in nexvert-backend/src/routes/users/initialize.ts
// (utm_source / utm_medium / utm_campaign / utm_content / utm_term plus
// the explicitly-prefixed initial_landing_page / initial_referrer). The
// `initial_` prefix is load-bearing — stripping it would silently NULL
// the corresponding marketing-pipeline columns.
export const AttributionPayloadSchema = z
  .object({
    utm_source: z.string().max(200).optional(),
    utm_medium: z.string().max(200).optional(),
    utm_campaign: z.string().max(200).optional(),
    utm_content: z.string().max(200).optional(),
    utm_term: z.string().max(200).optional(),
    initial_landing_page: z.string().max(2000).optional(),
    initial_referrer: z.string().max(2000).optional(),
  })
  .partial();

// POST /api/users/initialize request body.
//
// `userId` here is Clerk's user ID (clerkUser.id / signUp.createdUserId);
// the worker uses it as the `users.id` primary key directly — there is no
// id remapping layer.
//
// Optional fields use `.nullable()` because the worker schema accepts
// either `undefined` (field omitted) or `null` (field present but cleared).
// We send `undefined` in practice, but the type union admits both shapes
// for parity with the worker's `.strict()` parser.
export const InitializeUserSchema = z.object({
  userId: z.string().min(1, 'User ID is required').max(64),
  email: z.string().email('Invalid email address').max(320),
  firstName: z.string().max(80).optional().nullable(),
  lastName: z.string().max(80).optional().nullable(),
  name: z.string().max(200).optional().nullable(),
  timezone: z.string().max(100).optional().nullable(),
  organizationName: z.string().max(200).optional().nullable(),
  organizationSlug: z
    .string()
    .max(100)
    .regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens')
    .optional()
    .nullable(),
  attribution: AttributionPayloadSchema.optional().nullable(),
});

// POST /api/users/initialize success-response body. We model only the
// fields the page actually reads — the worker also returns processing_time
// + assigned_role detail, but the page only needs `organization.id` for
// the post-success redirect. Extra fields are tolerated (no `.strict()`).
export const UserInitializationResponseSchema = z.object({
  success: z.boolean(),
  message: z.string().optional(),
  data: z
    .object({
      organization: z
        .object({
          id: z.string(),
          name: z.string().optional(),
          slug: z.string().optional(),
        })
        .nullable()
        .optional(),
      processing_time_ms: z.number().optional(),
    })
    .optional(),
  error: z.string().optional(),
});

export type InitializeUser = z.infer<typeof InitializeUserSchema>;
export type AttributionPayload = z.infer<typeof AttributionPayloadSchema>;
export type UserInitializationResponse = z.infer<typeof UserInitializationResponseSchema>;
