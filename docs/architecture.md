# Code-based portfolio | Migration notes

## Public by explicit approval

Each published case has an explicit access policy in `content/portfolio.ts`. For the current public release the server validates the article data at build time. Next.js prerenders each page and serves the 228 original media files directly under `/case-media/<directory>/`. Video playback uses ordinary static HTTP range requests. The reader does not depend on a database, CMS, session or hosted storage service. Password UI is lazy and absent from public article downloads. No source package or access credential belongs in this tree.

The [launch guide](launch.md) covers the current production path. The following sections describe the optional protected mode only.

## Optional protection

Each unlock uses an independent salted scrypt verifier with bounded input and a timing-safe comparison. A seven-day Secure, HttpOnly, SameSite=Lax host-only cookie is signed against the case slug, expiration and current verifier. HTTPS is required outside trusted loopback. Missing or malformed configuration leaves restricted cases locked. Public metadata and cover images must be explicitly cleared. Private responses are dynamic and served without shared caching. Next image optimization is limited to public sources. Article access also applies to the React Server Component transport.

In each Node process, five failed attempts per case and client in 15 minutes block further attempts. A second 30-attempt case cap and two in-flight verification slots limit concurrent load. Outside Vercel the server uses one shared local bucket and ignores forwarding headers. This is sufficient for local review. Hosted restricted cases additionally use two shared Vercel Firewall SDK limits before password verification. Missing rules or provider errors deny access. See the launch runbook for required settings. Never trust an arbitrary forwarded address. Authorizing a reader cannot prevent them from saving media already delivered to them.

## Private packages and storage

`CASE_STORAGE=local` is the default. Set CASE_STUDY_ROOT to an absolute directory outside the checkout. Each private release is trusted and read-only. Local media is checked against the manifest before first delivery and rechecked when the file changes. Full and partial video requests stream from disk. Anonymous viewers never get a filesystem path or origin URL.

For protected hosting the `CASE_STORAGE=r2` adapter signs read-only S3 requests for an immutable release prefix. It has only been tested against simulated transport. No bucket was created. Required server-only environment names are R2_ACCOUNT_ID, R2_BUCKET, R2_RELEASE, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. Use lowercase alphanumeric bucket and release names with hyphens. Pin each reviewed manifest independently via MPMD_MANIFEST_SHA256, ATLAS_MANIFEST_SHA256 and SAVED_ADDRESS_MANIFEST_SHA256. For new cases, uppercase the directory and replace hyphens with underscores.

Keep public R2 endpoints disabled. Object keys use `<release>/<directory>/<file>`. Use a least-privilege read identity, a separate trusted writer and immutable keys. Non-video bytes are compared with reviewed digests before delivery. For video, verify the full object on ingest, set the sha256 object metadata, and check with the package validation command. Streaming uses HEAD metadata, If-Match and byte ranges to pin the object revision during reads. A partial request does not independently hash the full remote video. Do not trust a writable or public origin.

Before activating restricted delivery, verify hosted policies, real range reads, video seeking, provider response limits and cache isolation. Keep the previous protected source packages outside Git. Access controls cannot recall downloaded originals.

## Local protected review

Restore only approved private packages outside the checkout. Set CASE_STUDY_ROOT to their absolute parent. Select the restricted policy and remove the corresponding public copies as described in the content workflow. Use `npm run review:access -- /absolute/private/new-access` to generate disposable local review credentials outside Git. Build and run with `node --env-file=/absolute/private/new-access/local.env node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3310`. Never display the contents of the access directory. Run `python3 tests/preview.py "$CASE_STUDY_ROOT" /absolute/private/new-access/review.txt --port 3310` to check the public and protected cases together.

## Only if private hosting is later approved

1. Confirm the current production deployment, build settings, aliases, environment scopes and rollback eligibility. Record the previous immutable asset release and manifest pins privately. Keep the old secrets intact for rollback. Review earlier public MPMD copies, preview access and exposed history separately. The new gate cannot revoke previous copies.
2. Use a private R2 bucket. Keep r2.dev and public domains off. Use a separate upload identity and a bucket-scoped read-only credential for the app. Upload the 231 verified files under an immutable prefix, retaining each directory, study.json, filename, original bytes and content type. Set custom metadata named `sha256` to the lowercase SHA-256 of each MP4. Do not transform or compress ranges. Store each exact manifest digest as a server variable. Publish a new prefix for every revision.
3. In the Vercel project retain Node 24, Next.js and the repository's npm build script, including development dependencies for the build. No install or build override should run a database command. Enable system environment variables. Set the following server variables separately for Preview and Production. Never give preview builds production secrets. Limit protected builds to trusted code. Confirm preview authentication and disable unnecessary sharing links.

| Variables | Value |
| --- | --- |
| VERCEL, VERCEL_ENV, VERCEL_URL | System values, enabled at build and runtime. The deployment host is a generated vercel.app hostname. |
| CASE_STORAGE | r2. Omit CASE_STUDY_ROOT on Vercel. |
| R2_ACCOUNT_ID, R2_BUCKET, R2_RELEASE | Account ID, bucket, immutable prefix. Use lowercase alphanumerics and hyphens for the latter two. |
| R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY | Bucket-scoped read-only S3 credentials |
| MPMD_MANIFEST_SHA256, ATLAS_MANIFEST_SHA256, SAVED_ADDRESS_MANIFEST_SHA256 | Lowercase SHA-256 of each unmodified study.json |
| CASE_SESSION_SECRET, RATE_LIMIT_SECRET | Two independent high-entropy secrets of at least 32 bytes. Keep each stable across instances of the same environment. |
| MPMD_PASSWORD_HASH, ATLAS_PASSWORD_HASH, SAVED_ADDRESS_PASSWORD_HASH | Separate verifiers from hashPassword in lib/cases/password.ts. Generate using secure hidden input. Never use local review passwords. |

4. Configure two [WAF Rate Limiting SDK](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk) rules. Use the SDK/API rate limit identifier condition and count by the SDK-supplied rate limit key, without additional IP or route grouping. Use fixed windows and deny excess attempts with 429. Proposed starting limits are `case-unlock-client` at 5 per 600 seconds per case and client and `case-unlock-study` at 30 per 600 seconds per case. Counts include successful checks. Confirm plan support and cost before activation. If the account cannot support both rules, stop before release. Missing identifiers, blocked calls and timeouts deny unlocks. Keep the local 15-minute failure guard. Check that deployment protection permits the SDK call on preview. If necessary use Vercel's scoped protection bypass for automation, only after approval.
5. Run `npm run check:release` in the configured release environment. This checks settings without calling a provider. The build does the same automatically when hosted. Run `npm run check:packages` in an isolated authorized environment with read-only R2 settings to verify all restricted object digests before promotion. Local `npm run check:output` checks the build with local originals. Protect the private packages from build contexts and static paths.
6. On an approved protected deployment test all routes, old bookmarks, cross-case denial, logout by expiry, invalid and correct access, shared limits on separate instances, video seeking and suffix requests, ATLAS playback, no shared caching, asset response limits, mobile Safari and the signed-out CV download. Confirm the two legacy content decisions and remove access to obsolete public material as separately approved. Obtain final launch approval.
