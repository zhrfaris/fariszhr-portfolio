# Code-based portfolio | Migration notes

## Boundaries

The parent checkpoint is `cb5448423f9df0075786283eddfe0104abc12cfc` on `feature/private-case-consolidation`. That working tree, its private backup, prior Git history and the deployed site remain separate. This branch leaves the legacy landing routes at / and /photography and keeps The Index at /index-preview. The Studio is /studio. Experience is /professional-experience. Existing case slugs remain under /portfolios. The temporary /portfolios redirect still returns to /.

| Previous dependency | Treatment on this branch |
| --- | --- |
| MongoDB, Prisma client, schema generation and synchronization | No database packages, schema scripts, clients or build-time queries |
| Dashboard, rich text editor, CMS actions, upload APIs, user sessions | Removed on this branch. No login, editor or CMS API fallback. Unknown cases and retired endpoints return 404. |
| Post metadata, ordering, publication state and access settings | Typed public registry. All three initial entries are published as restricted cases. This is a local policy choice, independent of legacy CMS records. |
| Server-fetched user, landing cards, gallery and old post slugs | Typed profile, known public cards, gallery adapter and explicit redirect list. Unavailable production-only photos, profile settings and historical articles were not fabricated. Reconcile outstanding URLs and records before replacing production. |
| Legacy authentication, encryption and Cloudinary upload keys, database connection and base URL | No longer required. Cloudinary continues to serve approved public media via URLs. Verify the canonical domain before public release. |
| Private case data and media | Server-only registry and per-request access check before reading any package, including player dependencies and range requests. No static anonymous article exports. |

## Protection

Each unlock uses an independent salted scrypt verifier with bounded input and a timing-safe comparison. A seven-day Secure, HttpOnly, SameSite=Lax host-only cookie is signed against the case slug, expiration and current verifier. HTTPS is required outside trusted loopback. Missing or malformed configuration leaves restricted cases locked. Public metadata and cover images must be explicitly cleared. Private responses are dynamic and served without shared caching. Next image optimization is limited to public sources. Article access also applies to the React Server Component transport.

In each Node process, five failed attempts per case and client in 15 minutes block further attempts. A second 30-attempt case cap and two in-flight verification slots limit concurrent load. Outside Vercel the server uses one shared local bucket and ignores forwarding headers. This is sufficient for local review. Multi-instance or serverless deployment requires a trusted edge throttle or shared limiter before launch. Never trust an arbitrary forwarded address. Authorizing a reader cannot prevent them from saving media already delivered to them.

## Private packages and storage

`CASE_STORAGE=local` is the default. Set CASE_STUDY_ROOT to an absolute directory outside the checkout. Each private release is trusted and read-only. Local media is checked against the manifest before first delivery and rechecked when the file changes. Full and partial video requests stream from disk. Anonymous viewers never get a filesystem path or origin URL.

The optional `CASE_STORAGE=r2` adapter signs read-only S3 requests for an immutable release prefix. It has only been tested against simulated transport. No bucket was created. Required server-only environment names are R2_ACCOUNT_ID, R2_BUCKET, R2_RELEASE, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. Use lowercase alphanumeric bucket and release names with hyphens. Pin each reviewed manifest independently via MPMD_MANIFEST_SHA256, ATLAS_MANIFEST_SHA256 and SAVED_ADDRESS_MANIFEST_SHA256. For new cases, uppercase the directory and replace hyphens with underscores.

Keep public R2 endpoints disabled. Object keys use `<release>/<directory>/<file>`. Use a least-privilege read identity, a separate trusted writer and immutable keys. Non-video bytes are compared with reviewed digests before delivery. For video, verify the full object on ingest, set the sha256 object metadata, and check with the package validation command. Streaming uses HEAD metadata, If-Match and byte ranges to pin the object revision during reads. A partial request does not independently hash the full remote video. Do not trust a writable or public origin.

Before any release verify hosted access policy, real range and suffix reads, video seeking, cache isolation, server and provider response limits, ATLAS request volume, failure behavior and mobile Safari. Avoid storing untrusted player code. No service was provisioned. Current public Git history still contains earlier MPMD material, so review those copies, old previews and existing public samples separately. The old main branch's build command remains unsafe for schema changes. Never use it as a deployment override.
