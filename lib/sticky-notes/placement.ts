import { bounds, positionAt } from "@/components/studio/sticky-notes/layout";
import { graphemes, type Layout, type Note, type Placement } from "@/components/studio/sticky-notes/model";

export type Cursor = Record<Layout, number>;
export type Rectangle = ReturnType<typeof rectangle>;

// Reserve space, never set a CSS height. The browser still wraps and grows the
// paper exactly as in Phase 1. Use upper estimates for Geist advances and
// additional space for fallback glyphs (some OSes split emoji sequences).
function advance(char: string) {
  if (char === "\t") return 4;
  if (/^[iljtfrI.,!:'| ]$/.test(char)) return 0.48;
  if (/^[a-z0-9]$/.test(char) && !/[mw]/.test(char)) return 0.68;
  if (/^[A-Z]$/.test(char) && !/[MW]/.test(char)) return 0.85;
  if (/^[ -~]$/.test(char)) return 1.05;
  if (/^\p{Script=Han}$/u.test(char)) return 1.15;
  return 1.5 * Math.max(1, Array.from(char).filter(c => !/[\p{Mark}\p{Cf}]/u.test(c)).length);
}

function lines(text: string, capacity: number) {
  let rows = 1, used = 0, word = 0;
  for (const { segment } of graphemes.segment(text)) {
    if (segment === "\n") {
      rows++;
      used = word = 0;
      continue;
    }
    const width = Math.min(capacity, advance(segment));
    const space = /\s/u.test(segment);
    if (used + width > capacity) {
      rows++;
      // A word moves to the next line unless it itself requires wrapping.
      used = !space && word + width <= capacity ? word : 0;
      word = used;
    }
    used += width;
    word = space ? 0 : word + width;
  }
  return rows;
}

export function reservedHeight(note: Note, layout: Layout) {
  const mobile = layout === "mobile";
  const inner = mobile ? 130 : 174;
  const rows = Math.max(4, lines(note.message, inner / (mobile ? 14 : 16)));
  const signature = note.name ? lines(note.name, inner / (mobile ? 12 : 13)) : 0;
  if (mobile) return Math.max(144, 44 + rows * 18.5 + (signature ? 10 + 16 * signature : 0));
  return Math.max(174, 57 + rows * 21.5 + (signature ? 13 + 18 * signature : 0));
}

export function rectangle(p: Placement, layout: Layout) {
  return { x: p.x, y: p.y, ...bounds(layout === "mobile" ? 158 : 212, p.height, p.angle) };
}

// Each layout advances independently. A caller must hold the allocation lock
// until BOTH cursors and the new row are durable, or roll all of them back.
export async function allocate(note: Note, cursor: Cursor,
  occupied: (layout: Layout, box: Rectangle) => boolean | Promise<boolean>) {
  const next = { ...cursor };
  async function place(layout: Layout) {
    const height = reservedHeight(note, layout);
    while (true) {
      const [x, y, angle] = positionAt(next[layout]++, layout === "mobile");
      const candidate = { x, y, angle, height };
      if (!await occupied(layout, rectangle(candidate, layout))) return candidate;
    }
  }
  const desktop = await place("desktop");
  const mobile = await place("mobile");
  return { desktop, mobile, next };
}
