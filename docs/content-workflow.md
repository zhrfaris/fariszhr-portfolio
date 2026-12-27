# Updating the portfolio through Codex

Start by checking the branch, status, untracked files and the most recent approved source. Preserve current edits. For this branch use the [database-independent build](../README.md). No dashboard, external credentials or database access are required for development.

## Where to edit

| Change | Source | What consumes it |
| --- | --- | --- |
| Publication, protection, approved cover, teaser, brand and title | `content/portfolio.ts` | Studio cards, public case metadata, route lookup and sitemap |
| Portfolio order | Order of entries in `portfolio` | Studio DOM order. Studio keeps its approved CSS slots. |
| Full study, originals and motion | Private `<directory>/study.json` and named sibling files outside the checkout | Shared editorial renderer and protected media route |
| Studio profile, name, role, email, LinkedIn, résumé file ID | `content/profile.ts` | Studio, Experience download, public header and footer, password form and SEO |
| Previous roles | `content/experience.ts` | Experience rows and the existing showcase |
| Legacy landing copy and card art | `landing` in `content/profile.ts` | Existing landing shell, profile faces, band and lanyard settings |
| Photography collections and order | `collections` in `content/collections.ts` | Published collections flatten into the original gallery, viewer and zine |
| Lab catalogue | `experiments` in `content/collections.ts` | Typed future catalogue only. Keep the original coming-soon destination until a page is approved. |
| Index destinations, redirects | `content/routes.ts` | Index, Studio and Next redirects |
| Site title, social image, canonical origin and description | `content/seo.ts` | Root metadata, sitemap and robots. Use the fixed apex origin for metadata. Keep navigation relative. |

## Case study changes

1. Choose a unique lowercase route slug and stable directory name. Keep existing slugs. Start a new study with `status: "draft"` and `access: { kind: "restricted", passwordEnv: "NAME_PASSWORD_HASH" }`. Never write passwords, password hashes or keys into content. A draft is absent from the public registry, media route, cards and sitemap. Marking a study published makes the public teaser visible. Changing its access to public also exposes its full approved package to anonymous requests. Require explicit approval for either publication change.
2. Each published directory has a matching static route segment under `app/(case-studies)`. Copy an existing thin page entry for a new approved slug and set its path to / followed by its directory. Keep the full original slug in the registry and manifest. Check the redirect table for collisions. Keep only approved public fields in the registry. Use the existing cover path or a cleared public Cloudinary delivery URL. The optional Studio slot describes an approved card layout. The three current slots are occupied. Do not squeeze extra cards into that design. A study without a Studio slot can still use the shared route.
3. Create or copy an authorized package outside Git and the Next project. The manifest is a JSON object with `study` and `files`. The article shape is defined by `components/case-study/types.ts` and checked at runtime in `lib/cases/manifest.ts`. Keep the same slug and directory as the registry. Preserve stable chapter IDs, labels, heading order, metadata, alt text, credits and exact image dimensions. Use existing story, findings, figure, split, principle, closing, demo and video blocks. Copy markup accepts only the checked editorial tags. Do not insert scripts, inline styles or arbitrary embeds.
4. Store originals as immediate sibling files. Each `files` entry maps an exact filename to its lowercase SHA-256 hex digest. Keep the manifest itself out of the map. Update digests only after verifying the original source. Review every player module, stylesheet, font and import before use. These are executable site dependencies. Preserve source resolution. Videos require a poster, storyboard, dimensions, alt text and caption. Verify autoplay, manual pause, fallback and reduced motion.
5. Use `npm run check:packages` to verify the published packages. To validate a draft before release, use a disposable private checkout with only the local registry status changed. Never publish this validation checkout. The reader caches immutable package data for the process lifetime. Restart the process after replacing a package. Rebuild for registry, profile, collection, redirect or presentation changes.
6. Use the review access generator only for local testing. For a real release set a high-entropy CASE_SESSION_SECRET of at least 32 bytes and a separate scrypt verifier in the configured environment name for each protected case. Call the repository's hashPassword helper only in a trusted offline tool with hidden input and secure output. Keep secrets out of arguments, shell history, logs and version control. Rotating a verifier revokes that case's signed sessions. Rotating the session secret revokes all of them.
7. Recheck public HTML, React Server Component responses, direct media URLs, optimizer denial, cross-case isolation, session expiry, back links, keyboard and touch behavior. Compare changed output against approved references at 1440, 1025, 1024, 651, 650, 390 and 375 px. Store all evidence outside Git.

## Photography, Lab and other content

- Give each collection a stable slug, title, draft or published status and ordered photos with unique IDs, alt text, approved img_url and native img_width and img_height. Existing Cloudinary URLs are transformed only by the existing public gallery helper. Do not put private mockups or uncleared photographs into these arrays. The original database gallery was unavailable. Empty arrays deliberately use the existing empty state.
- Lab records have a slug, title, status and local href. Add new experiences only when their design and assets are supplied. The reserved Archive route shows the existing photo gallery. The Lab route shows the existing availability notice. Keep both out of the sitemap until approved.
- The CV file ID drives separate view and download links. Check both in a signed-out browser before publication. Do not replace unavailable documents with guessed destinations.
- For moved URLs add an explicit source and destination to `redirects`. Use a temporary redirect until the mapping is approved. Check for loops, keep query parameters where needed and verify old bookmarks. Do not guess missing CMS slugs.
- Keep the renderer independent of source format. A future CMS adapter would return the existing public registry and validated study type through the same server boundary. It must never import private data into client code or bypass publication and access checks.
