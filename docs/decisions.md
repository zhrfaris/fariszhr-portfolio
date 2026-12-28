# Project Origin release decisions

Faris approved [cb950e6](https://github.com/zhrfaris/fariszhr-portfolio/commit/cb950e62bb22933523e49d25d78eabb7b968b1c3) on `feature/code-based-portfolio` for production. The release merges that exact application tree into `main`. The Git integration builds Production separately from the [approved preview](https://vercel.com/faris-azhar-s-projects/fariszhr-portfolio/dpl_uqD1P14vHXdVUDpgPMN6DNzBa36z). Check the deployment SHA and live aliases before reporting the served version.

Both domains are verified. The approved final host is `https://farisazhar.com`. Configure the permanent www redirect only after the apex serves the new release directly. See [the cutover and recovery instructions](launch.md#domain-cutover).

| Decision | Current implementation |
| --- | --- |
| Professional homepage | The Studio renders directly at `/`. The Index at `/index` connects Studio, Archive and Lab. Professional Experience uses `/experience`. |
| Studio desktop | Center the bento and footer together in a single viewport. Fit both dimensions when a browser sidebar or a shorter window reduces the available space. Keep the existing scrolling layout on mobile and portrait tablets. |
| Public case studies | MPMD, ATLAS and Saved Address serve approved articles and runtime files without application login. Vercel Preview protection remains independent. |
| Case study typography | Use the [shared MPMD V27 type scale](content-workflow.md#editorial-typography) for all three articles. Subtitles, body copy, lists and closing support text share a size of 12 px up to 650 px and 12.5 px above it. Keep mobile metadata at 12.5 px. |
| Editorial tables · 28 December 2026 | Faris approved Option B (Header Only) to keep chapter separators visually stronger than table rules. [One line under the headings and whitespace between rows](content-workflow.md#editorial-tables) replaces the row dividers in Guide 1.5. ATLAS has three matching tables. Released in `5cfc1b0`. |
| Saved Address | Preserve the approved 4× desktop banner and high-resolution PNGs for all eleven illustrations. |
| Access controls | Password activation and private storage are deferred. The optional server gateway, sessions, rate limiter and R2 adapter remain available. Previously published material cannot be recalled from copies or history. |
| Content management | Edit typed content and validated article data through code. No CMS, database, migrations or schema synchronization are needed. |
| Archive and Lab | Both paths return 200 with distinct canonical URLs, one shared Coming Soon screen, no indexing and a link back to The Index. The photography bookmark redirects to Archive. |
| Permanent retirement | `/portfolios/extend-booking-mid-service` and `/portfolios/crypto-staking` return 404 directly. No substitutes, listings or sitemap entries. Legacy data is untouched. |

Coming Soon and error page redesigns are deferred until after launch. See the [launch guide](launch.md) for verification, domain cutover and rollback.
