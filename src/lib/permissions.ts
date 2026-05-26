// Source of truth for all Nexvert RBAC permission keys.
// This file is the canonical copy.
//
// CRITICAL: This file must stay **byte-identical** with:
//   - app/src/lib/permissions.ts
//   - admin/src/lib/permissions.ts
//
// CI lint (scripts/lint-enum-keys.ts) enforces this. When you change one
// copy, change all three in the same PR. The mirroring pattern (no shared
// workspace package, just literal copies) is lifted from sitewarming-worker.

export const PERMISSIONS = {
  // --- tools ------------------------------------------------------------
  /** Run any tool (anonymous tools bypass this; signed-in users need it for non-anonymous tools). */
  TOOLS_RUN: 'tools.run',
  /** Create / update / delete tools in the registry (admin). */
  TOOLS_MANAGE: 'tools.manage',
  /** View the tool categories list (admin read-only — split from _MANAGE per audit-01 P1-5). */
  TOOL_CATEGORIES_VIEW: 'tool_categories.view',
  /** Create / update / delete tool categories (admin). */
  TOOL_CATEGORIES_MANAGE: 'tool_categories.manage',

  // --- users ------------------------------------------------------------
  /** View user list + user details (admin). */
  USERS_VIEW: 'users.view',
  /** Update user status (suspend / unsuspend), update profile fields (admin). */
  USERS_MANAGE: 'users.manage',
  /** Impersonate another user — sensitive, super_admin only by default. */
  USERS_IMPERSONATE: 'users.impersonate',

  // --- users: GDPR (reserved — Phase 4) ---------------------------------
  // Reserved per PRD-11 §17.2 / §17.3 (T-ADM-AUG-08). Keys exist in the
  // catalog but are NOT granted to any role yet. The corresponding endpoints
  // (`POST /api/admin/users/:id/gdpr-export`, `POST /api/admin/users/:id/gdpr-forget`)
  // return 501 Not Implemented in MVP. Phase 4 wires the actual export
  // pipeline (R2 ZIP + signed URL + Postmark) and the multi-sig forget
  // workflow (two super_admin approvals + 7-day cooling-off + PII scrub).
  /** Trigger a per-user GDPR data export. Phase 4 — endpoint currently returns 501. */
  USERS_GDPR_EXPORT: 'users.gdpr_export',
  /** Trigger a per-user GDPR right-to-be-forgotten purge (multi-sig + 7d cooling-off). Phase 4 — endpoint currently returns 501. */
  USERS_GDPR_FORGET: 'users.gdpr_forget',

  // --- drafts (PRD-08, reserved — Phase 4 support-tier reveal) ----------
  // Reserved per audit-01 P1-6. Drafts are user-owned (PRD-08) and the
  // per-user UserDraftsTab in the admin user-360 page is already gated by
  // USERS_VIEW (operator views the drafts of the user they're inspecting).
  // DRAFTS_VIEW_ALL is the broader, cross-user gate intended for a future
  // support-tier surface that lists draft content across all users for
  // abuse / spam / DPDPA-sensitive-payload audits. The key sits dormant in
  // the catalog now (no /api/admin/* route consumes it; no role grants it)
  // so Phase 4 can wire `GET /api/admin/drafts` + the corresponding admin
  // page without a same-PR backend↔portal↔admin lint break — mirrors the
  // USERS_GDPR_* reservation pattern.
  /** View drafts across all users (support-tier reveal flow). Phase 4 — no endpoint consumes this yet. */
  DRAFTS_VIEW_ALL: 'drafts.view_all',

  // --- organizations (PRD-16, Batch 02 Phase 2a) ------------------------
  // Clerk organizations + per-org RBAC. The roles `org:owner` / `org:admin`
  // / `org:member` are **Clerk-managed** — they are NOT rows in our `roles`
  // table. `pnpm db:seed:rbac` writes `role_permissions` mappings keyed by
  // those literal Clerk role-key strings, and `loadPermissions` unions the
  // platform role grants with the active-org role grants at request time
  // (see PRD-16 §11). The `/api/orgs/:slug/*` routes read `c.var.activeOrgId`
  // and 400 with `code: 'ORG_REQUIRED'` if absent.
  /** View an organization (members list, settings page browse). */
  ORG_VIEW: 'org.view',
  /** Update org profile / settings (name, slug, image, default permissions). */
  ORG_MANAGE: 'org.manage',
  /** View + manage org subscription / invoices / payment methods (org-scoped billing surface; PRD-07). */
  ORG_BILLING: 'org.billing',
  /** Delete the org — owner-only; gated by Clerk re-auth on the FE. */
  ORG_DELETE: 'org.delete',
  /** Transfer org ownership to another admin/member — owner-only. */
  ORG_TRANSFER: 'org.transfer',
  /** Create + revoke invitations to the org. */
  ORG_INVITE: 'org.invite',
  /** Remove a member from the org (or change their org-scoped role). */
  ORG_REMOVE_MEMBER: 'org.remove_member',

  // --- roles + permissions (RBAC management) ----------------------------
  /** View roles list. */
  ROLES_VIEW: 'roles.view',
  /** Create / update / delete roles, assign permissions to roles. */
  ROLES_MANAGE: 'roles.manage',
  /** View permissions list. */
  PERMISSIONS_VIEW: 'permissions.view',
  /** Create / update / delete permissions (rarely used — keys are usually code-defined). */
  PERMISSIONS_MANAGE: 'permissions.manage',

  // --- audit ------------------------------------------------------------
  /** View audit log entries. */
  AUDIT_VIEW: 'audit.view',

  // --- admin ------------------------------------------------------------
  /** Baseline gate for any /api/admin/* surface. Every admin nav item depends on this. */
  ADMIN_ACCESS: 'admin.access',
  /** System super-admin — bypasses all checks (loadPermissions sets isSuperAdmin=true if held). */
  ADMIN_SYSTEM: 'admin.system',

  // --- billing (PRD-07 Razorpay, Phase 4) -------------------------------
  // These keys are registered now (Phase 2a) ahead of their consumer endpoints
  // (Phase 4 Razorpay) because PRD-13 §11.1 defines the `support` system role
  // as holding billing.view + billing.refund. Keys sit dormant (no /api/admin/*
  // route consumes them yet) until T-181..T-189 land — same pattern used by
  // FEEDBACK_* in Batch 03 Slot 1.
  /** View subscription / invoice / payment details (admin billing surface). */
  BILLING_VIEW: 'billing.view',
  /** Issue refund against a Razorpay payment (sensitive — audited + freshness-gated). */
  BILLING_REFUND: 'billing.refund',

  // --- feedback (Batch 03 Slot 1) ---------------------------------------
  /**
   * View all feedback in admin inbox (list + detail + comments + attachments).
   * @deprecated Superseded by REPORTS_* — preserved for compatibility.
   */
  FEEDBACK_VIEW: 'feedback.view',
  /**
   * Update feedback status / priority / assignee, add admin comments, mark spam.
   * @deprecated Superseded by REPORTS_* — preserved for compatibility.
   */
  FEEDBACK_MANAGE: 'feedback.manage',

  // --- announcements (Batch 03 Slot 1) ----------------------------------
  /** Full CRUD on announcements + state transitions (draft → scheduled → live → expired → archived). */
  ANNOUNCEMENTS_MANAGE: 'announcements.manage',

  // --- reports (Batch 03 PRD-16) ---------------------------------------
  /** View report queue and detail (admin moderation). */
  REPORTS_VIEW: 'reports.view',
  /** Update report status, dedup link, internal notes (admin moderation). */
  REPORTS_MANAGE: 'reports.manage',
  /** Send templated email reply to a report (admin moderation). */
  REPORTS_REPLY: 'reports.reply',
  /** Export reports as CSV — gated to super_admin by default to limit PII exfiltration. */
  REPORTS_EXPORT: 'reports.export',

  // --- comments moderation (Batch 03 PRD-13 / PRD-18) -------------------
  /** Hide / unhide / hard-delete / pin / unpin comments (admin moderation). */
  COMMENTS_MODERATE: 'comments.moderate',

  // --- engagement analytics (Batch 03 PRD-14 / PRD-18) ------------------
  /** View per-tool engagement dashboards + leaderboards (admin analytics). */
  ENGAGEMENT_ANALYTICS_VIEW: 'engagement_analytics.view',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** All permission keys as an array — useful for seeding and lint scripts. */
export const ALL_PERMISSION_KEYS: PermissionKey[] = Object.values(PERMISSIONS);
