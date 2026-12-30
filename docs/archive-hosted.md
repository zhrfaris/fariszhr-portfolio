# Archive private integration

The regular build ships Coming Soon at /archive. It excludes the private routes and does not require Archive secrets or storage. The assembled preview tests authenticated Cloudinary derivatives and a simulated postcard flow. It rejects production mode. This document grants no deployment, migration or delivery permission.

## Isolate the runtime

Start with [the local rehearsal](archive-postcard-rehearsal.md). Keep its build copy, credentials, database, imagery, artwork and editorial files outside Git. Only run the assembly script on a clean, audited checkout. Use a separate database and encryption key for each environment and delivery mode. Never point the rehearsal or its destructive test suite at deployed storage.

For a separately approved, protected rehearsal, use a dedicated HTTPS preview origin. Confirm the platform strips incoming identity headers, supplies one trusted IP in x-vercel-forwarded-for and enforces deployment protection. Keep Basic credentials isolated to this host. Redact request bodies, Authorization, cookies, full outbound URLs, IPs, database parameters and provider responses from traces and logs. Do not permit analytics, shared caching or link rewriting.

| Setting | Private rehearsal contract |
| --- | --- |
| VERCEL_ENV and ARCHIVE_PRIVATE_QA | Both preview and hosted respectively. All other hosted combinations are closed. |
| ARCHIVE_PREVIEW_ORIGIN | Exact HTTPS origin without a trailing slash, port or path. |
| ARCHIVE_REVIEW_PASSWORD | Random 32 bytes or more encoded as unpadded base64url. Login name archive. |
| ARCHIVE_EDITORIAL and ARCHIVE_ARTWORK | Read-only absolute directories for the approved journal, collection.review, marks and Inter font. Verify availability in every function. |
| ARCHIVE_CLOUD_MANIFEST | Absolute path to the pinned allowlist. Provision separately through private runtime storage. |
| NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and CLOUDINARY_API_SECRET | Existing account name and server signing secret. The read path does not need an upload API key. |
| ARCHIVE_PREVIEW_DATABASE_URL | Dedicated postgresql URL with credentials and optional sslmode=require. Certificate verification is mandatory. |
| ARCHIVE_PREVIEW_KEY | Separate random 32-byte key encoded as unpadded base64url. Preserve through the lifetime of any unexpired cards. |
| ARCHIVE_DELIVERY | Omit for simulation. Only the explicit resend-test value enables the provider test adapter. |
| RESEND_API_KEY and ARCHIVE_RESEND_FROM | Only for an authorized sandbox test. Use a sending-only key and an approved bare sender address. |

The local alternative requires ARCHIVE_PRIVATE_QA=loopback-only with no VERCEL_ENV. It uses only the Unix socket and mock inbox. To exercise the same authenticated photo reader locally, explicitly set ARCHIVE_PHOTO_SOURCE=cloudinary and supply the manifest and Cloudinary settings. Keep the normal local derivative path for offline review.

## Media contract

Generate the sanitized allowlist offline with the three positional arguments to scripts/archive-preview/manifest.mjs in order. Supply the approved upload receipts, the derivative directory and a new destination file outside the checkout. The generator checks 18 groups of nine JPEGs, content hashes, ETags and dimensions. Independently reconcile the inventory with the connected account. Review any change to the pinned SHA-256 in scripts/archive-preview/hosted.ts before replacing the file. Never copy receipts, master files or credentials into the handoff.

The server signs exact versioned authenticated URLs. It checks response type, size and SHA-256 before returning any photo. It never requests new transformations. Browser caches are private for 15 minutes. Downloads use the same verified 2160 px variant and no-store. Upstream reads share a fixed 4 GiB budget per 31-day window in PostgreSQL, rounded up per request to KiB. Reservations include failed requests. Concurrent identical reads share one in-flight operation per process. A database reset or a new key resets accounting. This guard only covers the current application database and key. Check remaining account-wide credits and transfer on both platforms before any hosted test.

## Postcard contract

A migration owner must prepare the isolated schema separately. The runtime role needs USAGE on archive and SELECT, INSERT, UPDATE and DELETE on archive.cards and archive.limits. Keep schema ownership separate. Use the worker in scripts/archive-preview/worker.ts under the same private settings for bounded cleanup and retries. The build never migrates or schedules it. Test cleanup, backlog recovery and expiry as described in the local rehearsal.

Both modes require fictional .invalid addresses. The provider adapter sends a fixed synthetic invitation only to delivered@resend.dev. Its inert example link cannot open a card. No form values or valid recipient capability are included. Job IDs provide stable retry keys. The application accepts at most 40 new cards per 24-hour window, five per source in ten minutes and three per normalized recipient per day. A second shared budget covers all provider calls including retries at one per second and 40 per 24-hour window. These are fixed windows. Other projects may share the account. Keep a single test environment and check remaining free allowance before enabling any provider request.

## Release gates

Verify authenticated CDN retrieval and exact bytes, the trusted edge identity, runtime mounts, TLS database privileges, cleanup scheduling, cache isolation and platform quotas in the target environment. Replace filesystem assumptions with approved private storage if the target has no suitable mount. Do not bundle private inputs to work around missing storage. Test with synthetic data, including bad credentials, failed signatures, duplicate submissions, quota exhaustion and interrupted delivery.

Real delivery needs separate implementation and approval for domain authentication, abuse protection, signed webhook verification, suppression of bounces and complaints, retention and incident handling. The test adapter has no real-recipient mode. Keep Coming Soon and the delivery gates intact pending the release decision.
