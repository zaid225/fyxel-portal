// Source of truth for all Fyxel RBAC permission keys.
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
  // --- Teams-plan member lifecycle (Phase A, 2026-06-03 plan
  // §4.3) — these gate the bulk-invite + member-management surface
  // surfaced inside /orgs/:slug/members. All routes that consume
  // these keys must ALSO go through the `requireTeamsPlan` middleware
  // — permission grant alone is not sufficient; the active org's
  // subscription plan must be `'team'`. See planning/2026-06-03-PLAN-
  // teams-plan-org-management.md §4.3.
  /** Revoke a pending invitation (soft-revoke; row retained for audit). */
  ORG_REVOKE_INVITATION: 'org.revoke_invitation',
  /** Deactivate a member — retains the row + audit trail; blocks API access via middleware until reactivated. */
  ORG_DEACTIVATE_MEMBER: 'org.deactivate_member',
  /** Reactivate a previously-deactivated member (returns them to `active`). */
  ORG_REACTIVATE_MEMBER: 'org.reactivate_member',
  /** Hard-delete a member from the org — owner-only by default; GDPR-irreversible. */
  ORG_PERMANENTLY_DELETE_MEMBER: 'org.permanently_delete_member',
  /** Change a member's tool-scope (`all` vs `limited` + the `tools_allowed` list). */
  ORG_MANAGE_TOOL_SCOPE: 'org.manage_tool_scope',

  // --- platform organizations (PRD-batch-04 Slot 2, T-121) --------------
  // Three keys per planning/004-batch-04-platform-collaboration/tasks.md
  // §Slot 2 — the cross-org admin oversight surface. These are SEPARATE
  // from the per-org `org.*` block above: the `org.*` keys are written
  // into role_permissions keyed by Clerk role-key strings (`org:owner` /
  // `org:admin` / `org:member`) and union into the active-org grants at
  // request time (PRD-16 §11). The `organizations.*` keys here gate the
  // platform-admin surface — the cross-org table at `/admin/orgs`
  // (T-125), the admin org CRUD endpoints (`GET /api/admin/organizations`
  // + members + invites + audit trail per T-122), and the
  // /api/admin/organization-invites send/revoke/resend routes (T-122).
  //
  // Three-tier split (view → manage → invite) mirrors the WEBHOOKS_/
  // API_KEYS_ posture: VIEW is read-only for analyst tier (browse orgs +
  // member rosters for compliance audits + DSAR support), MANAGE is the
  // mutate gate for cross-org admin force-actions (rename, freeze, mark
  // delinquent, transfer ownership at admin level), and INVITE is the
  // separate gate for sending platform-level org invitations + revoking
  // outstanding ones. INVITE is split from MANAGE because support-tier
  // may resend a stuck invite during a customer ticket without holding
  // the broader MANAGE mutate scope. Keys sit in the catalog now so the
  // backend↔portal↔admin byte-identical lint stays green as soon as the
  // sibling Ralph iterations of T-122 / T-125 land their slices.
  /** View the cross-org admin table + per-org detail (members + invites + audit trail) (T-125). Read-only. */
  ORGANIZATIONS_VIEW: 'organizations.view',
  /** Mutate organizations at the platform-admin layer — rename, freeze, mark delinquent, transfer ownership, force-disable (T-122). */
  ORGANIZATIONS_MANAGE: 'organizations.manage',
  /** Send / revoke / resend platform-admin organization invitations (T-122 + T-123 Postmark invite template). Split from MANAGE so support-tier can resend stuck invites without the broader mutate scope. */
  ORGANIZATIONS_INVITE: 'organizations.invite',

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
  /**
   * Apply non-refund billing mutations — drift repair (apply provider state,
   * accept/ignore/escalate), subscription resync, manual reconcile-job trigger.
   * Per PRD-07d §8.2, this key gates the bulk of /admin/billing/reconciliation/*
   * write paths. Money-moving actions (refund initiation, push-internal-to-provider)
   * additionally require BILLING_REFUND. Backend-authoritative.
   */
  BILLING_MANAGE: 'billing.manage',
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
  /**
   * Soft-delete a feedback entry. Reserved for Slot 3 (PRD-feedback-intake §9 — super_admin only).
   * Key sits dormant in the catalog now; no /api/admin/feedback DELETE route consumes it yet.
   * Granted only to super_admin via the isSuperAdmin bypass; no role row references it.
   * @deprecated Slot 3 ships REPORTS_DELETE in its place; preserved for the dormant catalog mirror.
   */
  FEEDBACK_DELETE: 'feedback.delete',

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

  // --- chat moderation (Batch 04 / T-155) -------------------------------
  // Privacy-first admin room inspection. Holding this key grants METADATA-only
  // visibility into Team-plan chat rooms (room id/name, org, participant
  // roster, message COUNTS, timestamps, last-activity) for abuse triage —
  // NEVER message bodies/attachments at that level. Reading message CONTENT is
  // additionally default-denied and only unlocked while a live, time-boxed
  // inspection consent (granted by a room participant/owner, recorded in
  // `chat_moderation_consents`) exists for that room; every content read is
  // audit-logged. There is NO admin path to content without a live consent.
  // Granted to `admin` by the SEED; super_admin holds it via ALL_PERMISSION_KEYS.
  /** View Team-plan chat room metadata for moderation; content reads are consent-gated + audited (T-155). */
  CHAT_MODERATE: 'chat.moderate',

  // --- engagement analytics (Batch 03 PRD-14 / PRD-18) ------------------
  /** View per-tool engagement dashboards + leaderboards (admin analytics). */
  ENGAGEMENT_ANALYTICS_VIEW: 'engagement_analytics.view',

  // --- privacy / DPDPA / GDPR (PRD-19, Batch 03b launch-readiness) ------
  // Three keys per PRD-19 §11. Keys registered now so the
  // backend↔portal↔admin byte-identical lint stays green as soon as the
  // sibling Ralph iterations of T-402 land their slices. The /api/admin
  // routes consuming these (`GET /api/admin/consent-records`,
  // `GET /api/admin/data-export-requests`, `POST /api/admin/breach-notifications`)
  // are backend-owned; the admin FE consumes them via the SarQueueList
  // page + (forthcoming iterations) breach-declaration form + per-user
  // consent ledger tab.
  /** Read-only inspection of `consent_records` for DSAR support tickets (PRD-19 §5.9). */
  CONSENT_LEDGER_VIEW: 'consent_ledger.view',
  /** Declare a breach incident — triggers regulatory 72h clock + email broadcast (PRD-19 §5.8). super_admin only by default. */
  BREACH_REPORT: 'breach.report',
  /** Read-only inspection of `data_export_requests` (status + build latency) for SAR queue (PRD-19 §11). Does NOT grant download access — only the user holds the download token. */
  DATA_EXPORT_VIEW: 'data_export.view',

  // --- abuse / rate-limiting (PRD-21 §9, Batch 03 launch-readiness) -----
  // Two keys per PRD-21 §9. ABUSE_VIEW is read-only access to the orange/red
  // band review queue (`GET /api/admin/abuse-queue`) and per-user signal
  // detail. ABUSE_MANAGE is the mutate gate for clearing a flagged user's
  // score (`POST /api/admin/abuse-queue/:userId/clear`) AND for the runtime
  // IP/CIDR denylist CRUD (`POST/DELETE /api/admin/ip-blocklist`). Both keys
  // are admin-only by default; super_admin holds them via ALL_PERMISSION_KEYS.
  /** View the abuse-review queue + per-user abuse_signals detail (PRD-21 §9). */
  ABUSE_VIEW: 'abuse.view',
  /** Clear an abuse score / status + manage the IP-blocklist runtime fallback (PRD-21 §9). */
  ABUSE_MANAGE: 'abuse.manage',

  // --- support tickets (PRD-25, Batch 03b launch-readiness) ------------
  // Three keys per PRD-25 §4 — the admin support queue (T-408). Keys
  // registered now so the backend↔portal↔admin byte-identical lint stays
  // green as soon as the sibling Ralph iterations of T-408 land their
  // backend slice (`GET /api/admin/support/tickets` + the assign / status /
  // priority / tags / messages routes per PRD-25 §4). The admin FE
  // consumes these via the SupportList queue page + SupportTicketDetailDrawer.
  /** View the unified admin support ticket queue and detail thread (PRD-25 §4). */
  SUPPORT_VIEW: 'support.view',
  /** Assign / re-prioritize / tag / status-transition tickets, plus post `is_internal_note` (PRD-25 §4). */
  SUPPORT_MANAGE: 'support.manage',
  /** Post a public reply on a ticket — outbound email sent via Postmark (PRD-25 §4, PRD-17 `support-reply` template). */
  SUPPORT_REPLY: 'support.reply',

  // --- incident response (PRD-26, Batch 03b launch-readiness) -----------
  // Three keys per PRD-26 §8 — the admin incident response queue (T-409).
  // Keys registered now so the backend↔portal↔admin byte-identical lint
  // stays green as soon as the sibling Ralph iterations of T-409 land their
  // backend slice (`GET /api/admin/incidents` + the create / update /
  // resolve / subscriber-revoke routes per PRD-26 §8). The admin FE
  // consumes these via the IncidentsList queue page + IncidentDetailDrawer
  // + IncidentSubscribersList page.
  /** View the admin incident response queue and detail timeline (PRD-26 §8). */
  INCIDENT_VIEW: 'incident.view',
  /** Create / post updates / resolve incidents — operator authoritative actions feed the public status page (PRD-26 §8). */
  INCIDENT_MANAGE: 'incident.manage',
  /** View + revoke status-page email subscribers (PRD-26 §2). PII-sensitive list of email addresses; gate is separate from INCIDENT_VIEW so a triage-only operator never reaches the subscriber roster. */
  STATUS_SUBSCRIPTIONS_VIEW: 'status_subscriptions.view',

  // --- feature flags (PRD-30, Batch 03b launch-readiness) ---------------
  // Two keys per PRD-30 §10 — the admin feature flag CRUD UI (T-413).
  // Keys registered now so the backend↔portal↔admin byte-identical lint
  // stays green as soon as the sibling Ralph iterations of T-413 land
  // their backend slice (`GET/POST/PATCH/DELETE /api/admin/flags` +
  // `POST /api/admin/flags/:id/kill` + `POST /api/admin/flags/:id/clear-cache`
  // per PRD-30 §6). PRD-30 §10 explicitly REJECTS a third FLAGS_KILL_ONLY
  // key at v1 — killswitch trigger requires FLAGS_MANAGE.
  /** View the flag list + targeting rules + evaluation analytics (PRD-30 §10). Read-only. Required for the `Admin > Reliability > Feature Flags` nav item. */
  FLAGS_VIEW: 'flags.view',
  /** Mutate flag rows — create / update / delete / kill / clear-cache. Killswitch trigger requires this key (no separate FLAGS_KILL_ONLY at v1 per PRD-30 §10). */
  FLAGS_MANAGE: 'flags.manage',

  // --- public API keys (PRD-31, Batch 03b launch-readiness) -------------
  // Two keys per PRD-31 §9 — admin oversight of user/org-issued API keys
  // (T-414). API keys themselves are user-created at /settings/api; the
  // admin surface is the cross-user roll-up for incident response (leaked
  // key revocation, abuse-pattern audit, per-key telemetry review). Keys
  // registered now so the backend↔portal↔admin byte-identical lint stays
  // green once the sibling Ralph iterations of T-414 land their backend
  // slice (`GET /api/admin/api-keys` + `POST /api/admin/api-keys/:id/revoke`
  // per PRD-31 §9). API_KEYS_MANAGE defaults to super_admin since revoke
  // immediately breaks customer integrations — gate is intentionally
  // higher-trust than API_KEYS_VIEW (which support-tier holds for triage).
  /** View the admin API key roll-up + per-key usage telemetry (PRD-31 §9). Read-only. */
  API_KEYS_VIEW: 'api_keys.view',
  /** Emergency-revoke a user/org API key — immediately breaks customer integrations (PRD-31 §9). super_admin only by default. */
  API_KEYS_MANAGE: 'api_keys.manage',

  // --- outbound webhooks (PRD-32, Batch 03b launch-readiness) -----------
  // Two keys per PRD-32 §6 — admin oversight of user/org-configured outbound
  // webhook endpoints + delivery health (T-415). Endpoints are user-created
  // at /settings/webhooks; the admin surface is the cross-customer roll-up
  // for incident response (failing endpoint flooding the DLQ, customer-reported
  // signature mismatch, replay-from-admin during partial outages). Keys
  // registered now so the backend↔portal↔admin byte-identical lint stays
  // green once the sibling Ralph iterations of T-415 land their backend
  // slice (`GET /api/admin/webhook-endpoints` + `GET /api/admin/webhook-deliveries`
  // + `POST /api/admin/webhook-deliveries/:id/replay` + `POST /api/admin/webhook-endpoints/:id/disable`
  // per PRD-32 §6). WEBHOOKS_MANAGE defaults to super_admin since disable
  // immediately breaks customer integrations + replay generates outbound
  // HTTP traffic — gate is intentionally higher-trust than WEBHOOKS_VIEW
  // (which support-tier holds for triage). Mirrors API_KEYS_VIEW/MANAGE
  // posture from PRD-31 — same two-tier rationale.
  /** View the admin webhook endpoint roll-up + delivery health dashboard (PRD-32 §6). Read-only. */
  WEBHOOKS_VIEW: 'webhooks.view',
  /** Emergency-disable a webhook endpoint + replay any delivery (PRD-32 §6). Disable immediately stops customer's event stream; replay generates outbound traffic. super_admin only by default. */
  WEBHOOKS_MANAGE: 'webhooks.manage',

  // --- integrations (PRD-34e, Batch 03b phase-3b-gdrive) ----------------
  // Four keys per PRD-34e §13 — admin oversight of third-party integrations.
  // Drive is the only active provider at MVP; Dropbox + OneDrive are
  // placeholder rows on the index page. Keys registered now so the
  // backend↔portal↔admin byte-identical lint stays green as soon as the
  // sibling Ralph iterations of T-GDRIVE-50/51/54/56 land their backend
  // slices (`/api/admin/drive/credentials`, `/api/admin/drive/connections`,
  // `/api/admin/drive/audit`, `/api/admin/drive/metrics` per PRD-34e §12).
  //
  // Three-tier split (read → write → rotate / disconnect) lets analyst hold
  // VIEW for monitoring while support-tier holds the user-connections
  // disconnect gate for incident response. INTEGRATIONS_WRITE and
  // INTEGRATIONS_CREDENTIALS_ROTATE default to super_admin since both
  // mutate the prod OAuth credential — credential rotation also requires
  // dual-approval (PRD-34e §9.3, server-enforced; the second key still
  // gates the *initiation* of the flow). Mirrors the WEBHOOKS_VIEW/MANAGE
  // + API_KEYS_VIEW/MANAGE two-tier rationale, extended to a third tier
  // because force-disconnect is a separate sensitivity class (per-user PII
  // disclosure to Google's revoke endpoint) vs credential CRUD.
  /** View integrations index, Drive overview metrics, credentials list (masked), connections roster, audit log (PRD-34e §13). Read-only. */
  INTEGRATIONS_READ: 'integrations.read',
  /** Create / update / deactivate Drive OAuth credentials, manage non-rotation lifecycle (PRD-34e §13). Prod writes additionally gated by INTEGRATIONS_PROD_ACK env var (PRD-34e §6). super_admin only by default. */
  INTEGRATIONS_WRITE: 'integrations.write',
  /** Initiate rotation; approve / cancel rotations (PRD-34e §9.3). Approval additionally requires `super_admin` role and `actor_admin_id ≠ initiator_admin_id` (server-enforced dual-approval). super_admin only by default. */
  INTEGRATIONS_CREDENTIALS_ROTATE: 'integrations.credentials_rotate',
  /** Force-disconnect a user's Drive connection — calls Google's revoke endpoint + flips local state to `revoked` (PRD-34e §8.3). support-tier holds this for incident response; the typed-email confirm modal is server-enforced. */
  INTEGRATIONS_USER_CONNECTIONS_DISCONNECT: 'integrations.user_connections_disconnect',

  // --- legal (PRD-18, Batch 03b launch-readiness) -----------------------
  // Two keys per PRD-18 §9. Backend owns the `legal_documents` registry +
  // `legal_acceptances` ledger; `POST /api/admin/legal/publish` is the
  // sole mutation surface (super_admin-only by default — the publish
  // immediately fires a re-accept blocker for every user the next time
  // they hit the FE, so the gate is intentionally maximally restrictive).
  // `LEGAL_LEDGER_VIEW` is the read-only inspection surface that
  // support-tier holds for DSAR + compliance audit triage; the SEED-08
  // role-seeder grants it to `support` per PRD-18 §9.
  //
  // `LEGAL_PUBLISH` is NOT in any role's default set — super_admin holds
  // it implicitly via the super_admin-bypass codepath in
  // `requirePermission()`. PRD-18 §9 explicitly prohibits self-grant via
  // PRD-03 permission_overrides for this key.
  /** Publish a new version of any legal document (POST /api/admin/legal/publish). super_admin only by default — fires re-accept blocker chain on material changes (PRD-18 §9). */
  LEGAL_PUBLISH: 'legal.publish',
  /** Read-only inspection of `legal_acceptances` for compliance audits + DSAR support tickets (GET /api/admin/legal/acceptances) (PRD-18 §9). Standard PRD-03 override semantics apply. */
  LEGAL_LEDGER_VIEW: 'legal.ledger_view',

  // --- blog platform (Track B — /api/admin/blog/*) ----------------------
  // One key for the whole admin blog surface at v1: domain-config CRUD,
  // manual pipeline generation (POST /api/admin/blog/generate) and the
  // generation queue (GET /api/admin/blog/queue). Generation spends real
  // OpenRouter money on the node pipeline, so the gate is admin-tier by
  // default; a read-only BLOG_VIEW split can land later if support-tier
  // needs queue visibility without the spend surface.
  /** Manage the blog platform admin surface — domain configs, pipeline generation, generation queue (/api/admin/blog/*). */
  BLOG_MANAGE: 'blog.manage',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** All permission keys as an array — useful for seeding and lint scripts. */
export const ALL_PERMISSION_KEYS: PermissionKey[] = Object.values(PERMISSIONS);
