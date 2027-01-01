"use client";

import { useLayoutEffect, useRef } from "react";

// Local centres in the approved Home tiles. Tablet reuses the Hall's
// 2 × 2 panel texture, whose first row starts one column farther right.
const panels = {
  desktop: { w: 684, h: 608, dx: 38, dy: 38, x: .2933, y: -.1199, parity: 0, repeats: 1 },
  tablet: { w: 684, h: 608, dx: 38, dy: 38, x: .48, y: 0, parity: 1, repeats: 2 },
  mobile: { w: 320, h: 504, dx: 32, dy: 42, x: .4305, y: -.298, parity: 0, repeats: 1 },
};

type Rect = Pick<DOMRect, "left" | "top" | "width" | "height">;

export function profileSlot(kind: keyof typeof panels, tile: Rect, card: Rect, height: number) {
  const m = panels[kind];
  const w = tile.width / m.repeats, h = tile.height / m.repeats;
  const mid = card.left + card.width / 2;
  // The jaw axis is at x=8.07 in front.svg, not at the centre of its
  // asymmetric 21 × 48 shadow box. The hook sits behind the rolled lip.
  const unit = height / 48;
  const reach = (40.3 - 5.8 - 5) * unit;
  let best: { x: number; y: number } | null = null;
  let score = Infinity;
  // Never extend a staggered row across a panel seam or its corner bolts.
  for (let j = 1; j * m.dy < m.h; j++) {
    const row = tile.top + (j * m.dy + m.y) * h / m.h;
    const y = row + Math.floor((card.top - row) / h) * h;
    const gap = card.top - y;
    if (gap > reach) continue;
    for (let i = 1; i * m.dx < m.w; i++) {
      if ((i + j) % 2 !== m.parity) continue;
      const column = tile.left + (i * m.dx + m.x) * w / m.w;
      const x = column + Math.round((mid - column) / w) * w;
      const distance = Math.abs(x - mid);
      if (distance > card.width / 2 - 18 * unit) continue;
      // Prefer a clearly exposed slot over one nearly covered by the card.
      const cost = distance + (gap < 6 ? w : 0);
      if (cost < score) {
        score = cost;
        best = { x: x - 8.07 * unit, y: y - 5.8 * unit };
      }
    }
  }
  return best;
}

export function ProfileClip() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const clip = ref.current!;
    const card = clip.parentElement!;
    const root = clip.closest<HTMLElement>(".studio-root")!;
    const layer = root.querySelector<HTMLElement>(".studio-preview .honey-panels")!;
    function position() {
      if (root.dataset.surface !== "pegboard") return;
      const paint = getComputedStyle(layer);
      const kind = paint.getPropertyValue("--profile-panel").trim() as keyof typeof panels;
      const panel = layer.getBoundingClientRect();
      const rect = card.getBoundingClientRect();
      const height = clip.getBoundingClientRect().height;
      const scale = height / parseFloat(getComputedStyle(clip).height);
      const [width, tileHeight] = paint.backgroundSize.split(" ").map(parseFloat);
      const slot = kind && scale && profileSlot(kind, {
        left: panel.left + parseFloat(paint.backgroundPositionX),
        top: panel.top + parseFloat(paint.backgroundPositionY),
        width, height: tileHeight,
      }, rect, height);
      if (slot) {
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
