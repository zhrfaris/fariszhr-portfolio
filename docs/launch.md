# Public launch

The current release uses Vercel's Next.js build and static file delivery. No case password, signing key, R2 account, shared rate limit, MongoDB or Prisma setup is required. Leave existing production environment settings and the previous deployment intact for rollback.

## URLs

| Preferred path | Page | Previous path | Status |
| --- | --- | --- | --- |
| / | The Studio | /studio | 308 |
| /index | The Index | /index-preview | 308 |
| /experience | Professional Experience | /professional-experience | 308 |
| /archive | Archive · shared Coming Soon | /photography | 308 |
| /lab | Lab · shared Coming Soon | /coming-soon | 307 |
| /mpmd | MPMD | /portfolios/one-booking-flow-every-delivery | 308 |
| /atlas | ATLAS | /portfolios/real-time-supply-and-demand-balancing-for-on-demand-services | 308 |
| /saved-address | Saved Address | /portfolios/one-address-every-service | 308 |

Vercel uses index.html for the root document. Keep the internal `/portfolio-directory` build path distinct from the visible `/index` URL. Check the directory links and canonical URL on the hosted preview, since a 200 alone can be the Studio homepage.

The existing /portfolios temporary redirect points directly to /. The directory and Back links stay within the current environment. Bookmarks to /case-art/<original-slug>/<file> redirect temporarily to the matching static media URL. The sitemap includes Studio, Index, Experience and all three cases. Archive and Lab retain their current availability states and remain excluded. Only the intended production host is indexable.

## Retired URLs

The two addresses in the [decision log](decisions.md) must return a direct HTTP 404. Keep them out of listings, metadata, redirects and the sitemap. Test both before and after release. This decision applies to the replacement site only.

## Approved production release

- Approved application revision `cb950e62bb22933523e49d25d78eabb7b968b1c3`. The release branch contains the approved high-resolution Saved Address visuals and Studio viewport fitting. Keep their assets and styles frozen.
- The previous production revision was `5b3a5b3f5dae6c75709932e057598591e1332983`. The rollback target for this cutover is [the existing production deployment](https://vercel.com/faris-azhar-s-projects/fariszhr-portfolio/dpl_8UVw5kJdfZ7RvKp91JSW2LXo2nZa). Before launch the apex sent a 308 to www, which served Production directly. Both hosts passed Vercel verification and HTTPS checks.
- The release owner approved the merge, production build and domain cutover. Verify the current state through [Deployments](https://vercel.com/faris-azhar-s-projects/fariszhr-portfolio/deployments) and [Domains](https://vercel.com/faris-azhar-s-projects/fariszhr-portfolio/settings/domains). Build success, production assignment and domain cutover are separate checks.

## Release procedure

1. Use the approved release branch and verified recovery checkpoint. Public repository history and cached files can outlast later restrictions. Before pushing, check the Vercel production branch is main, preview protection is active, Node 24 is selected and no old build overrides are set. Confirm the Git integration will build the requested feature branch only as Preview. Preview authorization covers the feature branch only.
2. Push only the reviewed feature branch to the existing GitHub project. Leave repository visibility intact. Use the existing linked Vercel project and the Next.js preset, npm ci and npm run build. Leave output directory at the framework default. The build checks each approved static file and renders the three pages. No new environment variables or external services are needed. Keep Preview separate from Production and avoid sharing old production secrets with Preview.
3. On the approved preview verify all eight routes, old bookmarks, anonymous access within the preview, motion, noindex, signed-out CV download, and byte ranges on the MP4. Test a real mobile device. Do not remove preview-level deployment protection to test an article.
4. Record the current known-good production deployment and aliases. Confirm both retired URLs still return 404 and complete the domain checks below. Obtain separate release approval. Merge the reviewed change into main only with permission and let the production integration rebuild with VERCEL_ENV=production. Do not promote a preview build with preview robots metadata.
5. Smoke test the live root, Index, Experience, all three articles, redirects, public video seeking and the six-entry sitemap. Verify the apex has indexable public metadata. Noncanonical deployment aliases must still send noindex.

## Domain cutover

- Use https://farisazhar.com for canonical metadata. Deployment aliases and previews send noindex. Both domains are verified. Do not alter DNS or mail records for this cutover.
- After verification and approval, edit the apex binding. Remove its redirect and connect it directly to Production. Keep www serving Production. Confirm both return the site directly via HTTPS with no host redirect. Never enable a reverse redirect while apex still sends visitors to www. Allow existing permanent redirects to age out and check previously used and clean browser profiles.
- Wait for the separately authorized production rebuild. Verify root 200, canonical and Open Graph tags, robots, sitemap, all page redirects, anonymous article access and video playback. After the two-host checks, edit www to redirect to farisazhar.com with 308. Test a nested canonical URL and query string on www. Check browser fragment retention. Keep both certificates valid.
- Verify both hosts using GET requests without automatic redirect following first. Follow individual paths later with a low redirect limit. Confirm no loops.

## Rollback

On a release failure stop the cutover. If the new www redirect was enabled, remove it first and verify both hosts directly before considering any reversal. Use Vercel's prior known-good deployment without rebuilding the legacy database branch. Test cached redirects with clean and previously used browsers. Keep existing production credentials intact. For this release, restore the original apex-to-www 308 only after www serves the former deployment directly. Avoid rebuilding the legacy application or changing production data.
