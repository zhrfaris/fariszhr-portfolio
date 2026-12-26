# Studio and Professional Experience review

The implementation starts at the verified Index tip `cccc0dcd330d4bdd6ef0c071f15c016931de5c4c`. The Index remains at `/index-preview`. Only its Studio destination changed. The application homepage, login, CMS, gallery and portfolio routes retain their existing behavior.

## Run the isolated preview

Use Node 24 and the locked dependencies. In a clean checkout without secrets, run `npm ci --ignore-scripts` if dependencies are missing. Run these from the project root.

```sh
npm run build:index-preview
python3 -m http.server 3192 --bind 127.0.0.1 --directory out/index-preview-site
```

Open `/index-preview/`, `/studio/` or `/professional-experience/`. Only serve a successful fresh export. The preview stages specific sources in a temporary directory with a clean build environment, a CSP and no database, session, API, or middleware. The root, photography and coming-soon pages in this export are review boundaries. The Studio case studies, résumé, email and LinkedIn remain real outbound links. Never proxy missing pages to production. The ordinary app build can read MongoDB. Do not use it for isolated QA.

## Design contracts

- The Studio and Experience share a scoped layout outside the public Lenis wrapper. Keep the CSS cascade in order. The original hash switch is replaced by actual routes. Experience returns to Studio and the Studio footer opens the local Index in a new tab.
- The static data in `components/studio/jobs.ts` supplies the five rows. The showcase uses native touch scroll, scroll snap and mouse capture below 650px. SVG filter IDs use unique suffixes for the duplicated sticker track.
- Preserve the original binary assets in `public/studio-assets`. The reference has 44 embedded data URLs with 35 distinct payloads. The middle case is deliberately unlinked.
- The freeze applies to the screenshots and the controls. Keep both the original and candidate captures when investigating a difference.

## Repeat the checks

Use Python with Playwright, NumPy and Pillow. Set `CHROMIUM` to a Chromium executable if it is not at `/usr/bin/chromium`. Use identical browser and system font versions for both sides. Start two additional loopback servers in separate terminals.

1. On port 3190 serve the output of `npm run build:index-preview` from an independent archive of the verified commit, using that commit's dependencies.
2. On port 3191 serve the untouched Studio Polish HTML as `polish.html` (SHA-256 `b85dcd170a2b1081049c7f7332eccdbc0d77ff667296f3498ef5b7cc35e6891d`) alongside the untouched Case Concepts bytes as `ref.html`. The SHA-256 must be `be626de7eb8bc1f51186097a4b2bf4773555057295050e55e48e9b09b2f4a65c`. The Responsive Review SHA-256 is `d884a29063e4ab9d91bb8fe596a89c5ca250c91e4a8e54cd272e1e60965ab3a4`. Its iframe contains that same HTML with the Experience hash selected.

```sh
export PYTHONDONTWRITEBYTECODE=1
export RESULTS="$(mktemp -d)"
PAGE=index-preview python3 preview/qa/visual.py
PAGE=studio python3 preview/qa/visual.py
PAGE=professional-experience python3 preview/qa/visual.py
python3 preview/qa/screen.py
python3 preview/qa/states.py
python3 preview/qa/polish.py
python3 preview/qa/interaction.py
python3 preview/qa/footer.py
node --require tsx/cjs preview/qa/gate.cjs
```

Each visual run writes full PNG pairs, absolute RGB diffs, geometry and a JSON report before asserting exact equality. No tolerance or masking is applied. Run the commands independently so a failure remains visible. The screen check supplements failed full-page comparisons with fixed viewport captures. Full-page capture may repaint transformed and rounded edges even between two screenshots of the same HTML. The state check uses a fresh page per hover. The gate test substitutes synthetic data, credentials and cookies and blocks Prisma imports.

Before release, validate the real case slugs and unlock flow in an authorized test environment, check a public Drive download, and review the existing Index contrast exception. Homepage cutover and any publishing remain separate work.

## Final approval and merge checks

The approved design ends at `b95641c`. Two explicit footer revisions followed the Polish HTML. The three arrows use the same paths with a 16-unit viewBox, and desktop hover adds a 1px underline without changing the text or arrow color. The Polish HTML remains unchanged. Its strict image checks still flag the larger arrows. Keep the original comparison results, inspect the diff coordinates and run `footer.py` for the approved behavior.

For the final local check against `origin/main` at `5b3a5b3`:

- The isolated export passed. The unmodified app route tree passed Next.js production compilation with `--experimental-build-mode compile` without database credentials. The regular build reads MongoDB during prerendering.
- A separate checkout with only the database adapter replaced by in-memory test records generated all 31 pages. This exercised the real middleware, authentication, server actions, page rendering and cookie handling. It did not test database connectivity, writes, production records or media uploads.
- Signed-out dashboard and draft access redirected to login. Incorrect credentials failed, valid credentials allowed the profile and draft preview, and sign-out restored denial. Draft content stayed off the public page and sitemap. Wrong case passwords left the sections API locked. The correct password returned the full case with a Secure, HttpOnly, SameSite=Lax cookie. Clearing the cookie restored the gate.
- The Index matched the recovered export at five widths. Experience matched the original HTML at five widths. Across 42 Studio responsive captures and five Studio hover captures, 39 differed from Polish. Every changed pixel was within the approved arrow rectangles. Separate static-versus-app captures matched geometry at all 12 combinations. Two Experience captures showed raster variance that repeated captures resolved without changes.
- The original homepage remains at `/`. The Index stays at `/index-preview` with noindex. The Studio and Experience are separate public routes. The branch includes the recovered Index changes to Next.js, Sharp, Node middleware and the build script. Confirm hosting uses the lockfile and has no schema-push override.

Before release, check both real case links, LinkedIn and anonymous Drive download from a network that permits those destinations. The Drive connector returned a public PDF, but the public URL could not be exercised through this environment's proxy. Confirm the configured canonical domain and production data separately. No homepage cutover is part of this change.
