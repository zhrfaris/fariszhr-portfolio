# Editorial case studies

The MPMD reference is commit `746f7aa88a4d4272809a7157025fc129b2be468e`. The integration starts at the Studio checkpoint `a141b02`. The preview branch’s static builder and Vercel configuration are excluded.

## Publication and editing

- The CMS post at `one-booking-flow-every-delivery` controls publication, access, portfolio listing, title and excerpt in metadata, and the locked teaser. No post is created by this change. A missing or inactive post returns the existing not-found page.
- The Studio card opens `/portfolios/one-booking-flow-every-delivery`. The approved Back link returns to `/studio`. Registered studies have their own body even when the CMS has no legacy sections. Other empty posts still use `/coming-soon`.
- The server registry in `content/case-studies/index.ts` maps a slug to typed defaults. To add a future project, register a new data module and its private artwork directory. Use unique lowercase anchor IDs, image filenames and copy slots. Keep all project data out of client imports.
- To edit a narrative block in the existing CMS, give a Section the exact title `Case: business-1` (or another `slot` in the data file). Paragraphs, lists, emphasis, bold and line breaks are supported. The section replaces just that block. Remove the override to restore the approved copy. Ordinary sections are retained for the existing locked teaser. Hero, metadata layout, figures, chapter ordering and closing copy remain versioned. Use the authenticated author preview to check unsaved changes.
- Images come from `/case-art/[slug]/[file]` with fresh CMS access checks and private, no-store responses. Author preview requires a matching authenticated owner. The image optimizer excludes this path. No resize, public asset mirror, migration or new environment variables are needed.

## Validation

With Node 24, locked dependencies, a generated Prisma client and the source commit fetched, run the following in separate terminals from the project root.

```sh
bash preview/qa/mpmd-local.sh
```

```sh
python3 preview/qa/mpmd.py
node --require tsx/cjs preview/qa/gate.cjs
```

The runner builds an isolated copy of HEAD using synthetic records and serves the approved HTML on loopback. Use the local test passcode `local-case-pass` only in this disposable build. The Playwright suite requires Chromium at `/usr/bin/chromium`, Pillow and NumPy. It writes unmasked reference, actual and diff PNGs in `out/mpmd`. The three-page Studio export keeps its historical outbound link since it has no CMS.

Before release, verify the actual post slug, publication and lock settings, Preview-only database and secrets, and deployment protection. The normal build performs database reads. Do not run schema sync to populate a missing post.
