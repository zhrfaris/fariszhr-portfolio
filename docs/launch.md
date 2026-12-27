# Public launch

The current release uses Vercel's Next.js build and static file delivery. No case password, signing key, R2 account, shared rate limit, MongoDB or Prisma setup is required. Leave existing production environment settings and the previous deployment intact for rollback.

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

The existing /portfolios temporary redirect points directly to /. The directory and Back links stay within the current environment. Bookmarks to /case-art/<original-slug>/<file> redirect temporarily to the matching static media URL. The sitemap includes Studio, Index, Experience and all three cases. Archive and Lab retain their current availability states and remain excluded. Only the intended production host is indexable.

## Two older live URLs

Both /portfolios/extend-booking-mid-service and /portfolios/crypto-staking lack approved replacements. Each returns 404 in this candidate. Choose independently before cutover.

- To migrate, supply publication-cleared text and media, add an approved entry and map its old URL to the new canonical article with a 308.
- If an equivalent destination already exists, approve its exact path and add a direct 308 to the redirects table. For a temporary migration, a 307 can instead point at a maintained, approved legacy URL.
- To retire the article, approve keeping the current 404 or explicitly returning 410. Do not route readers to unrelated work or guess content.

## Deployment after approval

1. Review the local checkpoint and confirm clearance to publish the three articles and their originals. Public repository history and cached files can outlast later restrictions. Authorize the remote push separately. Before pushing, check the Vercel production branch is main, preview protection is active, Node 24 is selected and no old build overrides are set. Confirm the Git integration will build the requested feature branch only as Preview. If automatic builds are enabled, get preview authorization with push approval.
2. Push only the reviewed feature branch to the existing GitHub project. Leave repository visibility intact. Use the existing linked Vercel project and the Next.js preset, npm ci and npm run build. Leave output directory at the framework default. The build checks each approved static file and renders the three pages. No new environment variables or external services are needed. Keep Preview separate from Production and avoid sharing old production secrets with Preview.
3. On the approved preview verify all eight routes, old bookmarks, anonymous access within the preview, motion, noindex, signed-out CV download, and byte ranges on the MP4. Test a real mobile device. Do not remove preview-level deployment protection to test an article.
4. Record the current known-good production deployment and aliases. Resolve the two legacy URL decisions and complete the domain checks below. Obtain separate release approval. Merge the reviewed change into main only with permission and let the production integration rebuild with VERCEL_ENV=production. Do not promote a preview build with preview robots metadata.
5. Smoke test the live root, Index, Experience, all three articles, redirects, public video seeking and the six-entry sitemap. Verify the apex has indexable public metadata. Noncanonical deployment aliases must still send noindex.

## Domain cutover

- The canonical metadata origin is https://farisazhar.com. There is no application host redirect. Deployment aliases and previews send noindex. The verified www host currently serves production. The apex redirects to www with 308 and ownership verification is pending.
- In Vercel, open Project → Settings → Domains → farisazhar.com. Copy the exact current TXT verification value. At the authoritative DNS provider add it at `_vercel.farisazhar.com` (host `_vercel` if the zone is appended). Preserve existing records. Keep both current domain bindings. Confirm TXT propagation, then check verification, configuration and TLS in Vercel. Use the project's displayed DNS targets only if Vercel reports a remaining configuration issue.
- After verification and approval, edit the apex binding. Remove its redirect and connect it directly to Production. Keep www serving Production. Confirm both return the site directly via HTTPS with no host redirect. Never enable a reverse redirect while apex still sends visitors to www. Allow existing permanent redirects to age out and check previously used and clean browser profiles.
- Promote the approved build only after release authorization. Verify root 200, canonical and Open Graph tags, robots, sitemap, all page redirects, anonymous article access and video playback. After the two-host checks, edit www to redirect to farisazhar.com with 308. Test a nested canonical URL and query string on www. Check browser fragment retention. Keep both certificates valid.
- Verify both hosts using GET requests without automatic redirect following first. Follow individual paths later with a low redirect limit. Confirm no loops.

## Rollback

On a release failure stop the cutover. If the new www redirect was enabled, remove it first and verify both hosts directly before considering any reversal. Use Vercel's prior known-good deployment without rebuilding the legacy database branch. Test cached redirects with clean and previously used browsers. Keep existing production credentials intact. The protected local parent ad49aa6 requires its separate private packages and secrets. Restoring the parent alone will not erase already published files or Git history.
