---
name: chat-first-durable-object
description: nexvert-backend chat (Batch-04) is the FIRST + only Durable Object in the repo; wrangler DO blocks + ChatRoom export live here
metadata:
  type: project
---

Chat (Batch-04: T-151/152/153/156) introduced the FIRST Durable Object in
nexvert-backend. Before it, the repo had NO `durable_objects` / `migrations`
blocks in any wrangler config and no DO class.

What landed (so future DO work can copy the pattern):
- DO class: `src/durable-objects/ChatRoom.ts` (`extends DurableObject` from
  `cloudflare:workers`, WebSocket Hibernation API: `ctx.acceptWebSocket`,
  `webSocketMessage/Close/Error`, `ctx.getWebSockets()`, `ws.serializeAttachment`).
- Exported as a NAMED export from `src/index.ts` (`export { ChatRoom }`) —
  required so the runtime can instantiate the binding.
- Binding `CHAT_ROOM` (class_name `ChatRoom`) + `migrations: [{ tag: "v1",
  new_sqlite_classes: ["ChatRoom"] }]` added to ALL THREE wrangler.*.jsonc.
- `CHAT_ROOM?: DurableObjectNamespace` added to `Bindings` in
  `src/middleware/auth.ts` (optional so non-chat routes typecheck).

**Why optional binding matters:** the WS route + the HTTP→DO notify path BOTH
guard `c.env.CHAT_ROOM` presence — WS returns 501 NOT_IMPLEMENTED when unbound,
notify is a silent no-op. So the app builds + runs in dev before the binding is
provisioned. Persist-first: Postgres is source of truth; the DO only fans out
realtime AFTER the route's DB write commits.

**Testing constraint:** the repo's vitest runs in `node` env, NOT
`@cloudflare/vitest-pool-workers`. So DO logic is unit-tested by stubbing
`cloudflare:workers` (`vi.mock`) + a fake `DurableObjectState.getWebSockets()`
with fake sockets (`tests/chat-room-do.test.ts`). Real multi-client WS is a
manual QA step, not CI. Pulling in workerd-pool vitest was out of scope.

**Plan-gate convention (T-156):** chat hides its existence for non-Team plans
via `src/middleware/auth/notFoundForNonTeamsPlan.ts` (returns 404, NOT the 403
that `requireTeamsPlan` returns). This 404-vs-403 split is documented in
`service-error.ts` PLAN_GATE_REQUIRED comment — reuse `notFoundForNonTeamsPlan`
for any future "hidden" Team-only feature, `requireTeamsPlan` for discoverable
plan-gated ones.
