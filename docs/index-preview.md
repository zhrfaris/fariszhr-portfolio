# The Index v1

These notes record the frozen Index commit. For the current three-page preview, including the updated Studio destination and the outbound links, see [Studio preview](studio-preview.md).

**Approved and frozen.** The reviewed preview supersedes the original spatial HTML for header placement, responsive layout and touch behavior. The route remains at `/index-preview` with noindex and nofollow. The homepage is unchanged.

## Design baseline

- Keep local Geist, the cutting mat, soft ground shadows, original card surfaces and nine WebPs. The foreground-to-background order is film, rotary controller, camera, keypad, oscilloscope and PCB.
- At 740px and below, keep the header right-aligned, text above the large cropped artwork and a single centered card column capped at 420px.
- Above 740px, align the header with the headline, place artwork to the right and use three cards across. Through 1100px, constrain the copy and place each CTA below its description. Preserve the artwork clearance through the transition to desktop.
- Cards start assembled with a white Visit label on #ff6509. Above 740px with hover and a fine pointer, hover or keyboard focus reveals the exploded sprite and graphite CTA. Preserve the 105ms fade and staggered 196ms overshoot. On mobile or touch-only devices keep the assembled artwork and orange CTA, including during presses. Keep the focus outline on every device. Reduced motion removes transitions and press displacement.
- Use one link per card with prefetch disabled. Studio goes to `/`, Archive to `/photography` and Laboratory to `/coming-soon`.

## Validation

- Local Prisma Client generation passed. Prisma verified a writable primary on a temporary loopback MongoDB replica set. Next dev served the preview and session endpoint successfully. No database push or production access.
- All nine WebPs match the original integration archive byte for byte. Lint and TypeScript passed on the frozen implementation.
- Chromium layout checks passed at 390, 768, 897, 1024 and 1440px. The responsive refinement preserved the 390px capture and changed only the header at 1440px.
- Checked keyboard focus on all cards, mouse behavior at 740, 741 and 1440px, and emulated touch at 390 and 1024px. Tap feedback, orange mobile CTA and desktop overshoot passed. Earlier checks covered reduced motion, image loading and one-tap navigation.
- Known accessibility issue from axe testing: white on #ff6509 measures 2.95:1 against a 4.5:1 small-text target. The approved color is retained. Review the exception before release. Physical devices, other browser engines and authenticated CMS flows remain unverified.

## Isolated static review

With locked dependencies installed, run `npm run build:index-preview`. Serve only `out/index-preview-site/` on a dedicated origin. For example, run `python3 -m http.server 3192 --bind 127.0.0.1 --directory out/index-preview-site` and open `http://127.0.0.1:3192/index-preview/`.

- The build stages an explicit list of source files in a temporary directory. It reuses the frozen route, public layout, Lenis, Geist and WebPs. The separate root layout omits session initialization. No Prisma generation, application secrets, external uploads or Atlas access are needed. The normal build and its access controls are unchanged.
- The three links keep their original paths. Each opens a local notice with a link back. No CMS, sign-in, API, case-study routes, middleware or server functions are exported. Unknown paths must return 404. Never proxy missing paths to the portfolio.
- The static output is checked for unexpected top-level entries and known service references. A same-origin content security policy restricts requests. For reproducible isolation, run the build with network egress denied and without credentials. Use only a successful fresh export.
- After separate approval, use a standalone static project with no Git connection, domains shared with production, integrations or inherited secrets. Enable reviewer-only access. Upload only the export contents. Do not upload the repository or `.next`. Do not push to the existing linked project for this review.

Validated on Node 24 with outbound networking denied and a cleared environment. Chromium matched all five frozen screenshots pixel for pixel. All three links and return navigation worked without external requests. Keyboard, pointer, touch emulation and reduced motion passed. Requests to CMS, authentication, upload and case-study paths returned 404.

## Before publication

Follow the [Vercel Preview checklist and local build results](vercel-preview.md). The full application build generates Prisma Client and runs Next.js without applying database changes. Hosted preview and production release require separate approval. Replacing the homepage also requires routing and metadata approval.
