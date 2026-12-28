# Updating the portfolio through Codex

Start by checking the branch, status, untracked files and the most recent approved source. Preserve current edits. For this branch use the [database-independent build](../README.md). No dashboard, external credentials or database access are required for development.

## Where to edit

| Change | Source | What consumes it |
| --- | --- | --- |
| Publication, protection, approved cover, teaser, brand and title | `content/portfolio.ts` | Studio cards, public case metadata, route lookup and sitemap |
| Portfolio order | Order of entries in `portfolio` | Studio DOM order. Studio keeps its approved CSS slots. |
| Public copy and assets | `content/articles/<directory>.json` and `public/case-media/<directory>/` | Server-rendered shared template, original media and motion |
| Restricted study, originals and motion | Private `<directory>/study.json` and named sibling files outside the checkout | Shared editorial renderer and protected media route |
| Studio profile, name, role, email, LinkedIn, résumé file ID | `content/profile.ts` | Studio, Experience download, public header and footer, password form and SEO |
| Previous roles | `content/experience.ts` | Experience rows and the existing showcase |
| Legacy landing copy and card art | `landing` in `content/profile.ts` | Existing landing shell, profile faces, band and lanyard settings |
| Photography collections and order | `collections` in `content/collections.ts` | Reserved gallery data. The current Archive displays Coming Soon |
| Lab catalogue | `experiments` in `content/collections.ts` | Typed future catalogue only. Keep the original coming-soon destination until a page is approved. |
| Index destinations, redirects | `content/routes.ts` | Index, Studio and Next redirects |
| Site title, social image, canonical origin and description | `content/seo.ts` | Root metadata, sitemap and robots. Use the fixed apex origin for metadata. Keep navigation relative. |

## Case study changes

1. Choose a unique lowercase route slug and stable directory name. Keep existing slugs. Start a new study with `status: "draft"` and `access: { kind: "restricted", passwordEnv: "NAME_PASSWORD_HASH" }`. Never write passwords, password hashes or keys into content. A draft is absent from the public registry, media route, cards and sitemap. Marking a study published makes the public teaser visible. Public access publishes only the approved article and media copies. Require explicit approval for either publication change.
2. Each published directory has a matching static route segment under `app/(case-studies)`. Copy an existing thin page entry for a new approved slug and set its path to / followed by its directory. Keep the full original slug in the registry and manifest. Check the redirect table for collisions. Keep only approved public fields in the registry. Use the existing cover path or a cleared public Cloudinary delivery URL. The optional Studio slot describes an approved card layout. The three current slots are occupied. Do not squeeze extra cards into that design. A study without a Studio slot can still use the shared route.
3. For a public study, keep just the validated article fields in content/articles, without a study wrapper, private metadata or the source file list. Put only approved original assets in its flat public/case-media subdirectory, including the player files and dependencies. No screenshots, source maps, review data, settings, documents or input packages. Review player scripts, CSS and SVGs before publication. Preserve original bytes, attribution and chapter IDs.
4. The public policy includes a mediaDigest. Compute this from the authorized source file list by sorting file names in JavaScript order, forming an array of [name, lowercase SHA-256 hex] pairs, JSON.stringify without spaces, then SHA-256 of that UTF-8 string. Check the result against the approved originals before changing the pin. Never regenerate it merely to bypass a failed validation. The build rejects unlisted or modified assets. Run npm run check:release, npm run check:packages, the build and npm run check:output.
5. To restore protection, prepare the private package outside Git before switching access to restricted. Remove the corresponding publication JSON and media directory from the new checkout. Restore the appropriate passwordEnv name (MPMD_PASSWORD_HASH, ATLAS_PASSWORD_HASH or SAVED_ADDRESS_PASSWORD_HASH). The hosted private configuration is required only for published restricted entries. See [protected delivery](architecture.md). Test direct URLs, old aliases and sessions. Neither a flag change nor deleting files recalls cached copies, prior deployments or public Git history. Review those separately.
6. Use the [anonymous preview checks](../README.md). Verify article and media links, keyboard and touch behavior, playback and reduced motion. Compare changed output at 1440, 1280, 1025, 1024, 651, 650, 390 and 375 px. Keep all QA evidence outside the checkout.

### Editorial typography

Use the MPMD V27 type scale shared by all study routes. Keep editorial type in `components/case-study/case-study.css`. Reserve study-specific styling for layout and artwork. Use the same h3 style for stories, features and principles. Preserve the original typography inside motion demos and product images.

| Role | Desktop | Mobile up to 650 px |
| --- | --- | --- |
| Title, chapter, subsection (Geist) | 27 / 18 / 16 px | 23 / 16 / 14 px |
| Metadata label (Plus Jakarta Sans), value (Geist) | 11 / 11.5 px | 12.5 / 12.5 px |
| Subtitle, body (Plus Jakarta Sans) | 12.5 / 12.5 px | 12 / 12 px |
| Closing key line (Geist) | 20 px | 17.5 px |

Use the same size for subtitles, paragraphs, list items and closing support text. Mobile metadata stays at 12.5 px. The existing compact tablet title is 26 px at 651–760 px. Check computed font, size, weight, line height, tracking, color and wrapping for each role on all pages when changing the shared styles.

### Editorial tables

Place a native table directly inside the story block. Use `th scope="col"` for column headings and `th scope="row"` for row labels. The [shared styles](../components/case-study/variants.css) draw a continuous 1 px `#E9EBE8` line below the headings. Keep 10 px below heading text and 10 px above and below each body cell at every width. Leave the body and final edge unruled.

Check all three tables in ATLAS (`#investigation` and `#prevention`), including Map mode versus Manual Allocation. Preserve the content-based width, column spacing, wrapping and 2 px chapter separators with their white highlight. Tables within images, product interfaces and motion demos keep their original appearance.

## Photography, Lab and other content

- Give each collection a stable slug, title, draft or published status and ordered photos with unique IDs, alt text, approved img_url and native img_width and img_height. Existing Cloudinary URLs are transformed only by the existing public gallery helper. Do not put private mockups or uncleared photographs into these arrays. The original database gallery was unavailable. The gallery remains offline during launch.
- Lab records have a slug, title, status and local href. Add new experiences only when their design and assets are supplied. Both reserved routes render `components/common/coming-soon.tsx`. Edit this single component for future shared changes. Keep their separate canonical metadata and return link to The Index. Keep both out of the sitemap until approved.
- The CV file ID drives separate view and download links. Check both in a signed-out browser before publication. Do not replace unavailable documents with guessed destinations.
- For moved URLs add an explicit source and destination to `redirects`. Use a temporary redirect until the mapping is approved. Check for loops, keep query parameters where needed and verify old bookmarks. Do not guess missing CMS slugs.
- Keep the renderer independent of source format. A future CMS adapter would return the existing public registry and validated study type through the same server boundary. It must never import private data into client code or bypass publication and access checks.
