# The Index v1

Use the [current local workflow](../README.md) for builds and tests.

## Design baseline

- Keep local Geist, the cutting mat, soft ground shadows, original card surfaces and nine WebPs. The foreground-to-background order is film, rotary controller, camera, keypad, oscilloscope and PCB.
- At 740px and below, keep the header right-aligned, text above the large cropped artwork and a single centered card column capped at 420px.
- Above 740px, align the header with the headline, place artwork to the right and use three cards across. Through 1100px, constrain the copy and place each CTA below its description. Preserve the artwork clearance through the transition to desktop.
- Cards start assembled with a white Visit label on #ff6509. Above 740px with hover and a fine pointer, hover or keyboard focus reveals the exploded sprite and graphite CTA. Preserve the 105ms fade and staggered 196ms overshoot. On mobile or touch-only devices keep the assembled artwork and orange CTA, including during presses. Keep the focus outline on every device. Reduced motion removes transitions and press displacement.
- Use one link per card with prefetch disabled. Studio goes to `/`, Archive to `/archive` and Laboratory to `/lab`. Both availability notices link back to `/index`.
