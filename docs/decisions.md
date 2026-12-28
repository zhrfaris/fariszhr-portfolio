# Project Origin release decisions

The following choices are approved and implemented on `feature/code-based-portfolio`. Authorization covers a Git push and a protected Vercel Preview. A commit does not prove deployment. Check the Vercel deployment against the exact Git SHA for Preview status. Production requires separate approval.

| Decision | Current implementation |
| --- | --- |
| Professional homepage | The Studio renders directly at `/`. The Index at `/index` connects Studio, Archive and Lab. Professional Experience uses `/experience`. |
| Studio desktop | Center the bento and footer together in a single viewport. Fit both dimensions when a browser sidebar or a shorter window reduces the available space. Keep the existing scrolling layout on mobile and portrait tablets. |
| Public case studies | MPMD, ATLAS and Saved Address serve approved articles and runtime files without application login. Vercel Preview protection remains independent. |
| Access controls | Password activation and private storage are deferred. The optional server gateway, sessions, rate limiter and R2 adapter remain available. Previously published material cannot be recalled from copies or history. |
| Content management | Edit typed content and validated article data through code. No CMS, database, migrations or schema synchronization are needed. |
| Archive and Lab | Both paths return 200 with distinct canonical URLs, one shared Coming Soon screen, no indexing and a link back to The Index. The photography bookmark redirects to Archive. |
| Permanent retirement | `/portfolios/extend-booking-mid-service` and `/portfolios/crypto-staking` return 404 directly. No substitutes, listings or sitemap entries. Legacy data is untouched. |

Coming Soon and error page redesigns are deferred until after launch. See the [launch guide](launch.md) for verification, domain cutover and rollback.
