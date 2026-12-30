# Sticky Notes foundation

Phase 2F uses local PostgreSQL for the shared development and QA Hall. Neon Free remains the future hosting target. Provider validation is deferred. The Studio is static. No database connection, SQL migration or credential is needed during the build. The browser only receives the shared-mode flag and fetches notes on demand. The API is always off on Vercel production and off by default on Preview. See the [isolated preview and recovery runbook](preview-runbook.md). No service is provisioned by this code.

See [moderation, anti-spam, backup and restore](moderation.md) for the local operator workflow and example Codex instructions.

## Local review

Choose the same `NOTES_STORAGE_MODE` for both build and start. With Node 24 and the checkout dependencies installed, run both commands in the backend worktree.

```sh
NOTES_STORAGE_MODE=memory npm run build
NOTES_STORAGE_MODE=memory npm start -- -H 127.0.0.1 -p 3627
```

| Mode | Data source |
| --- | --- |
| `local` (default production build) | Empty board initially. Browser-only persistence under `studio.sticky-notes.local.v2`. |
| `fixtures` (default during local development) | 56 Phase 1 examples plus the original local visitors. Only this mode reads the v1 key. |
| `memory` (explicit local QA) | One temporary shared board per Node process, initially empty. Reset by restarting the process. No browser storage reads or uploads. |
| `postgres-local` | Persistent local QA database on a private Unix socket. |
| `neon` | Dedicated development/QA endpoint pinned to a verified Neon branch. Supports loopback and explicitly authorized direct Vercel Preview. |

In shared modes, the server never imports browser data or the 56 examples. The Hall reads its visible region on open, after saving a message, on returning to the tab and when travelling beyond the current buffer. A stationary active tab does not poll or subscribe to live events. Keep QA secrets out of production and shared environment scopes. Only the branch-scoped opt-in documented in the runbook can enable direct Preview access.

## Local PostgreSQL

Use a dedicated empty QA database and an ordinary, non-owner login named `sticky_notes_qa` with no role memberships or DDL privileges. Create the role through an authorized, secure administrative session. Do not give the application schema ownership, administrative credentials or moderation access. In order, as the owner of this isolated database:

1. Apply [001_hall.sql](migrations/001_hall.sql) once.
2. Apply [002_submission_limits.sql](migrations/002_submission_limits.sql) once. Existing 001 databases start here with a fresh counter window. No visitor data is backfilled.
3. Apply [003_network_limits.sql](migrations/003_network_limits.sql) once. It adds the shared network window and retains the previous admission function for application rollback. Do not rerun 001 or 002 on an existing database. Test an encrypted backup first.
4. Create separate ordinary logins `sticky_notes_moderator` and `sticky_notes_backup`. Apply [grants-qa.sql](grants-qa.sql) after all three migrations. Reapply the grants after upgrading from 002.
5. Verify that the application role can submit and read, cannot change or delete visitor text and cannot create tables. Start with an empty board.

For local QA, use database `sticky_notes_qa` on port 5432 with a private, owner-only socket directory and TCP disabled. Supply the absolute path at runtime. Inject `NOTES_SENDER_SECRET` from a server-only secret file or secret store before starting a PostgreSQL server process. Use the same random 32-byte key encoded as 64 lowercase hexadecimal characters for every instance sharing this Hall. Never supply the backup key or operator roles to Next.js.

```sh
NOTES_STORAGE_MODE=postgres-local npm run build
NOTES_STORAGE_MODE=postgres-local NOTES_POSTGRES_SOCKET=/absolute/path/to/private/socket-directory \
  npm start -- -H 127.0.0.1 -p 3645
```

### Network boundary

Loopback always uses a single network bucket and ignores all forwarded addresses. Direct Preview ingress requires a full deployment and database allowlist. It rejects ambiguous peer addresses before issuing a cookie or accepting a submission. An upstream CDN or alternate domain is unsupported. Verify the real ingress independently before enabling shared writes.

### Deferred Neon validation

Use only a separately verified development branch on the existing Neon project. Never infer branch isolation from a Vercel environment label or reuse the shared Preview/Production credentials. Pin `NOTES_QA_ENDPOINT` and `NOTES_QA_BRANCH` first. Verify the branch marker on the dedicated runtime role. Inject `NOTES_DATABASE_URL` through a server-only secret store. Never use a public variable, a generic database URL, a shell argument containing a secret, a tracked file, or a log. Use the application role's pooled endpoint on port 5432. The adapter validates the Neon hostname and verifies the TLS certificate and hostname. The Phase 2B driver does not support mandatory SCRAM channel binding. A URL requiring it is rejected. If required by provider policy, review driver compatibility before proceeding and keep the policy in place.

```sh
NOTES_STORAGE_MODE=neon npm run build
# Run with the server secret already injected into the process environment.
NOTES_STORAGE_MODE=neon npm start -- -H 127.0.0.1 -p 3645
```

The lazy pool is shared per server process, with a maximum of three connections, an 8-second connection timeout, 20 seconds idle timeout and five minutes maximum lifetime. Prepared statements are disabled for transaction pooling. Restart the server to pick up changed configuration.

## HTTP contract

The Node handlers at `/api/notes` are enabled only in shared modes. GET requires the canvas layout and four integer edges in world pixels. Missing, inverted, repeated or oversized parameters return 400 before any database access. Example for a 1440 × 900 opening:

```text
/api/notes?layout=desktop&left=-405&top=-521&right=1995&bottom=1339
```

The query uses the existing GiST index for the requested layout. It returns visible notes whose rotated footprint intersects the box, ordered by creation time and ID. Partially clipped paper edges count. Each result includes both permanent placements so the browser can preserve orientation-specific geometry. A full-board read is available only to internal repository tests.

HEAD with `X-Notes-Session: 1` establishes a signed HttpOnly sender cookie on submission. No data or identity is fetched on the homepage. POST requires a matching local HTTP origin, JSON with message and optional name, and a lowercase UUID in the Idempotency-Key header. A successful write returns 201. A matching retry returns 200 with the original ID and placement. Changing the payload or replaying a moderated note returns 409. PostgreSQL rejects duplicates and rate-limited submissions with 429 and `Retry-After` in whole seconds. Moderation has no public HTTP endpoint.

The editor disables Attach while a quota timer runs. Editing the name or body does not shorten the quota. A duplicate warning instead follows the normalized message and clears when the message changes. Failed opening reads offer another attempt through the original View all notes control.

An unavailable database or invalid connection returns a non-cacheable 503 without internal details. A GET times out after 8 seconds per attempt and retries a transient failure once after 300 ms. A POST times out after 20 seconds and is retried only by the visitor. With the editor open, a failed submission preserves its draft and retry key for a manual retry. Closing the editor or reloading discards that in-memory state. There is no automatic upload or fallback to a different store.

## Camera and synchronization

The database window extends 480 px on desktop and 360 px on mobile beyond the visible canvas. When less than 128 px of coverage remains, the reader requests a new window. A 140 ms minimum interval coalesces fast movement. The DOM retains its original 80 px drawing margin. Only the grid and paper layers move during a drag.

Each open Hall owns a single reader. It keeps the previous snapshot on failure, ignores late responses and cancels obsolete reads on navigation, backgrounding, successful attach or close. A successful response replaces the snapshot, including removals, without appending duplicates. Reopening, returning to the tab, regaining focus or reconnecting triggers a fresh read. Overlapping resume events are combined. The sender immediately uses the exact confirmed placement for the existing landing animation, then fetches the surrounding notes. Other readers never adopt that camera. Crossing 650 px selects the original opening for the other layout.

## Allocation

The immutable reference positions are independent of sample copy. After those positions the original expanding rings can resume directly at either layout's cursor. The allocator reserves rotated rectangles with a 4 px gap, using conservative line widths for Geist and OS fallback glyphs. Reserved height is a collision envelope, never a CSS height. Very long compound emoji may reserve extra space. Confirm fallback behavior on physical devices before public release.

One PostgreSQL transaction locks the allocator row before checking request identity, finds free space using both GiST indexes, inserts the note and advances both cursors. Hidden notes keep their positions. Deletion blanks visitor text and retains a non-public reservation and request key. Normal reads never return internal keys. New allocation rules must preserve stored geometry and increment the layout version.

## Verification

`npm test` runs the in-memory contract, model, coordinate and regression checks. To run the separate PostgreSQL integration test, use an isolated disposable cluster with cluster_name set to `sticky_notes_qa`, a private Unix socket and a local role named `notes_qa` that can create a database.

```sh
NOTES_OPERATOR_ENV=local-qa NOTES_TEST_SOCKET=/absolute/path/to/private/socket-directory \
  node --conditions=react-server --import tsx --test tests/notes/postgres.integration.ts
```

The test creates a uniquely named scratch database, applies all three migrations there, uses two independent clients, exercises duplicate requests, overlap rejection, rollback and moderation, then removes only that database. Never use a shared or hosted cluster for this test.

## Further checks

Run the configuration and Route Handler tests without database credentials.

```sh
node --conditions=react-server --import tsx --test tests/notes/{storage,window-sync,sender}.integration.ts
```

With a disposable board, verify two isolated browser sessions, restart persistence, rejected writes during an outage and retry after losing a successful response. Check active connections before opening the Hall, during concurrent submissions and after the idle timeout. Test Neon wake latency, TLS, transaction pooling and actual Free usage separately when the dedicated project is available. A local run cannot establish those results. Before any public writes, review abuse prevention, moderation, recovery and error presentation.
