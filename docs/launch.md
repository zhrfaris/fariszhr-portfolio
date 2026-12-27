# Launch and rollback

The candidate runs locally. The steps involving GitHub, Vercel, Cloudflare, DNS or production require separate authorization. Keep the current production build available throughout. Do not run an older branch's database build script.

## URLs

| Preferred path | Page | Previous path | Status |
| --- | --- | --- | --- |
| / | The Studio | /studio | 308 |
| /index | The Index | /index-preview | 308 |
| /experience | Professional Experience | /professional-experience | 308 |
| /archive | Existing photography view, reserved | /photography | 308 |
| /lab | Existing coming-soon notice, reserved | /coming-soon | 307 |
| /mpmd | MPMD | /portfolios/one-booking-flow-every-delivery | 308 |
| /atlas | ATLAS | /portfolios/real-time-supply-and-demand-balancing-for-on-demand-services | 308 |
| /saved-address | Saved Address | /portfolios/one-address-every-service | 308 |

The Studio renders directly at the root. The directory at /index links within the current origin. The existing temporary /portfolios redirect points straight to /. The generic coming-soon URL remains temporary. The exposed media route uses the full original slug to preserve stable storage identifiers and per-case signatures. Only the three available public pages are included in the sitemap.

Two other live URLs require a launch decision. The production homepage and sitemap list /portfolios/extend-booking-mid-service and /portfolios/crypto-staking. These have no approved destination and will return 404 on this branch. Supply cleared replacements or mappings, or approve retirement. Legacy user and admin paths remain unavailable.

## Prepare a protected preview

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
5. Run `npm run check:release` in the configured release environment. This checks settings without calling a provider. The build does the same automatically when hosted. Run `npm run check:packages` in an isolated authorized environment with read-only R2 settings to verify all object digests before promotion. Local `npm run check:output` checks the build with local originals. Protect the private packages from build contexts and static paths.
6. On an approved protected deployment test all routes, old bookmarks, cross-case denial, logout by expiry, invalid and correct access, shared limits on separate instances, video seeking and suffix requests, ATLAS playback, no shared caching, asset response limits, mobile Safari and the signed-out CV download. Confirm the two legacy content decisions and remove access to obsolete public material as separately approved. Obtain final launch approval.

## Domain cutover

- The canonical metadata origin is https://farisazhar.com. There is no application host redirect. Deployment aliases and previews send noindex. The verified www host currently serves production. The apex redirects to www with 308 and ownership verification is pending.
- In Vercel, open Project → Settings → Domains → farisazhar.com. Copy the exact current TXT verification value. At the authoritative DNS provider add it at `_vercel.farisazhar.com` (host `_vercel` if the zone is appended). Preserve existing records. Keep both current domain bindings. Confirm TXT propagation, then check verification, configuration and TLS in Vercel. Use the project's displayed DNS targets only if Vercel reports a remaining configuration issue.
- After verification and approval, edit the apex binding. Remove its redirect and connect it directly to Production. Keep www serving Production. Confirm both return the site directly via HTTPS with no host redirect. Never enable a reverse redirect while apex still sends visitors to www. Allow existing permanent redirects to age out and check previously used and clean browser profiles.
- Promote the approved build only after release authorization. Verify root 200, canonical and Open Graph tags, robots, sitemap, all page redirects, password screens and protected media. After the two-host checks, edit www to redirect to farisazhar.com with 308. Test a nested canonical URL and query string on www. Check browser fragment retention. Keep both certificates valid.
- Verify both hosts using GET requests without automatic redirect following first. Follow individual paths later with a low redirect limit. Confirm no loops. Host-only sessions require re-entry on a different hostname.

## Rollback

Stop the cutover on any disclosure, broken access, unexpected indexing, media failures or loops. Remove the www redirect first if it has been activated. Keep both hosts serving directly while caches settle. Use Vercel's prior known-good deployment without rebuilding the database-dependent branch. Restore the matching private release and pins together for a code-based rollback. Restore the original apex redirect only when www serves directly and old reverse redirects no longer conflict. Recheck fresh and previously used browsers, the legacy site, TLS and access. Permanent route redirects can remain cached. Keep a compatible fallback for new paths before promotion.

For local recovery use the private checkpoint archive and its RESTORE.md. The previous commit is `6bcc281bbc0dff8edfe9e7c8484903e9237e9247`. Restore in a separate worktree and generate fresh local review credentials.
