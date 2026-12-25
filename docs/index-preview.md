# The Index v1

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

## Before publication

Inspect the effective hosting build command and environment variables before any push that could trigger a deployment. The repository build runs `prisma db push`. Use a non-mutating build path for preview, verify isolated cloud MongoDB and auth configuration, then test the production build and hosted preview. These checks remain outstanding. Obtain explicit authorization for publishing, merging or deploying. Replacing the homepage requires separate routing and metadata approval.
