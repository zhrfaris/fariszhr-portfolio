# Studio and Professional Experience review

Use the [current local workflow](../README.md) for builds and tests.

## Design contracts

- The Studio and Experience share a scoped layout outside the public Lenis wrapper. Keep the CSS cascade in order. The original hash switch is replaced by actual routes. Experience returns to Studio and the Studio footer opens the local Index in a new tab.
- The static data in `content/experience.ts` supplies the five rows. The showcase uses native touch scroll, scroll snap and mouse capture below 650px. SVG filter IDs use unique suffixes for the duplicated sticker track.
- Preserve the original binary assets in `public/studio-assets`. The reference has 44 embedded data URLs with 35 distinct payloads. The three case cards link to their same-origin portfolio routes.
- The freeze applies to the screenshots and the controls. Keep both the original and candidate captures when investigating a difference.
