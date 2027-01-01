"use client";

import { useLayoutEffect, useRef } from "react";

// Keep the same real slot through a resize. These are the handoff slot
// centres relative to the first seam, including the different tablet phase.
const anchors = {
  desktop: { x: 9 * 38 + .2933, y: 5 * 38 - .1199, width: 684, height: 608 },
  tablet: { x: 9 * 38 + .48, y: 2 * 38, width: 1368, height: 1216 },
  mobile: { x: 5 * 32 + .4305, y: 42 - .298, width: 320, height: 504 },
};

type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;

export function profileSlot(kind: keyof typeof anchors, tile: Rect, card: Rect, height: number) {
  const anchor = anchors[kind];
  // front.svg is 21 × 48 including shadow. Only the ivory jaw from
  // y=.75 to y=40.3 grips the card. Place 40% of that jaw below its edge.
  const unit = height / 48;
  const x = card.left + card.width / 2 - 8.07 * unit;
  const y = card.top - (40.3 - .4 * (40.3 - .75)) * unit;
  return {
    x, y,
    shiftX: x + 8.07 * unit - (tile.left + anchor.x * tile.width / anchor.width),
    shiftY: y + 5.8 * unit - (tile.top + anchor.y * tile.height / anchor.height),
  };
}

export function ProfileClip() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const clip = ref.current!;
    const card = clip.parentElement!;
    const root = clip.closest<HTMLElement>(".studio-root")!;
    const layer = root.querySelector<HTMLElement>(".studio-preview .honey-panels")!;
    const board = layer.parentElement!;
    function position() {
      if (root.dataset.surface !== "pegboard") return;
      const paint = getComputedStyle(layer);
      const kind = paint.getPropertyValue("--profile-panel").trim() as keyof typeof anchors;
      const panel = layer.getBoundingClientRect();
      const rect = card.getBoundingClientRect();
      const height = clip.getBoundingClientRect().height;
      const scale = height / parseFloat(getComputedStyle(clip).height);
      const [width, tileHeight] = paint.backgroundSize.split(" ").map(parseFloat);
      const slot = kind && scale && profileSlot(kind, {
        left: panel.left + parseFloat(paint.getPropertyValue("--seam-x")),
        top: panel.top + parseFloat(paint.getPropertyValue("--seam-y")),
        width, height: tileHeight,
      }, rect, height);
      if (slot) {
        board.style.setProperty("--phase-x", slot.shiftX + "px");
        board.style.setProperty("--phase-y", slot.shiftY + "px");
        clip.style.setProperty("--slot-x", (slot.x - rect.left) / scale + "px");
        clip.style.setProperty("--slot-y", (slot.y - rect.top) / scale + "px");
      }
      clip.style.setProperty("--slot-visibility", slot ? "visible" : "hidden");
    }
    position();
    const resize = new ResizeObserver(position);
    resize.observe(card);
    resize.observe(layer);
    const theme = new MutationObserver(position);
    theme.observe(root, { attributes: true, attributeFilter: ["data-surface"] });
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
      theme.disconnect();
      resize.disconnect();
    };
  }, []);
  return <div className="binder" ref={ref} aria-hidden="true" />;
}
