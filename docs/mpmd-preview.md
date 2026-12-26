# MPMD case study — V27 review

The approved V27 editorial design is incorporated into the isolated, database-free static preview build. The Studio MPMD card in that export opens `/case-study-preview/mpmd.html` in the same tab, and Back returns to Studio. The actual Next.js Studio page, existing CMS portfolio routes, and their access controls are unchanged.

- `preview/case-studies/mpmd.json`: case-specific banner, hero and chapter markup.
- `preview/render-case-studies.mjs`: shared shell, chapter navigation and generation/check command.
- `preview/case-study-site/`: generated HTML, shared stylesheet, progression script and original V27 binary assets.

Run `node preview/render-case-studies.mjs` after editing a case; run it with `--check` to verify generated output. Use the repository's existing isolated preview build to test the full site. Do not copy this directory into production public assets or remove existing access controls without separate approval. The preview is public as approved; noindex is not authentication.

All images and fonts are extracted without resizing or recompressing from V27. Browser and full Next.js export verification remain required before merge.
