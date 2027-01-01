import { bounds } from "./layout";
import type { Layout } from "./model";

// Figma 2439475853411618331, pegboard.mjs. Coordinates are in the
// unpanned board, angles CCW, x/y the rotated upper-left corner.
export const layouts = {
  desktop: { sx: 281.52, sy: -103, w: 684, h: 608, dx: 38, dy: 38, parity: 0, cw: 14, ch: 40 },
  mobile: { sx: 195.02, sy: 215, w: 320, h: 504, dx: 32, dy: 42, parity: 1, cw: 11.06, ch: 31.6 },
};
type Face = typeof layouts.desktop;
type Pose = { x: number; y: number; w: number; h: number; r: number };
export type Clip = Omit<Pose, "r"> & { ax: number; ay: number; depth: number };

export function panelSlots(m: Face) {
  const slots = [];
  for (let j = 1; j * m.dy < m.h; j++) {
    for (let i = 1; i * m.dx < m.w; i++) {
      if ((i + j) % 2 !== m.parity) slots.push([i * m.dx + .48, j * m.dy]);
    }
  }
  return slots;
}
const local = { desktop: panelSlots(layouts.desktop), mobile: panelSlots(layouts.mobile) };
const angle = (r: number) => r * Math.PI / 180;
export const edge = ({ x, y, r }: Pose, cx: number) => y - (cx - x) * Math.tan(angle(r));
export function fromCenter(cx: number, cy: number, w: number, h: number, r: number) {
  const c = Math.cos(angle(r)), s = Math.sin(angle(r));
  return { x: cx - (w * c + h * s) / 2, y: cy + (w * s - h * c) / 2, w, h, r };
}

type NoteGeometry = { id: string; x: number; y: number; angle: number; height: number };
type Placement = { y: number; pose: Pose; clip: Clip };
type Candidate = { ax: number; ay: number; min: number; max: number; ideal: number; distance: number };

// A clip sits over a real opening, with a small part of the slot visible
// above the jaw. Its grip range defines a band of feasible paper centres.
function candidates(note: NoteGeometry, layout: Layout, floor: number) {
  const m = layouts[layout];
  const width = layout === "mobile" ? 158 : 212;
  const pose = fromCenter(note.x, 0, width, note.height, -note.angle);
  const mid = pose.x + width * .5 * Math.cos(angle(pose.r));
  const half = width * .395;
  const target = Math.max(note.y, floor);
  const row = target + edge(pose, mid) - m.ch * .32;
  const options: Candidate[] = [];
  // Include both neighbours at a seam, even for negative world coordinates.
  const left = Math.floor((mid - half - m.sx) / m.w);
  const right = Math.floor((mid + half - m.sx) / m.w);
  const top = Math.floor((row - 2 * m.dy - m.sy) / m.h);
  const bottom = Math.floor((row + 2 * m.dy - m.sy) / m.h);
  for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
    for (const [u, v] of local[layout]) {
      const ax = m.sx + i * m.w + u, ay = m.sy + j * m.h + v;
      const distance = Math.abs(ax - mid);
      if (distance > half || Math.abs(ay - row) > 2 * m.dy) continue;
      const base = ay - edge(pose, ax);
      const min = Math.max(floor, base + .21 * m.ch);
      const max = base + .49 * m.ch;
      if (min <= max) options.push({ ax, ay, min, max, ideal: base + .32 * m.ch, distance });
    }
  }
  return options;
}

// Solve once for every material, before rendering. Preserve the supplied
// horizontal centres, rotations and paint order. Only the local presentation
// changes; no camera, theme or persisted coordinates enter the adjustment.
export function placeNotes(notes: NoteGeometry[], layout: Layout) {
  const m = layouts[layout];
  const width = layout === "mobile" ? 158 : 212;
  const rows = notes.map(note => ({
    note, ...bounds(width, note.height, note.angle),
    options: [] as Candidate[], earliest: -Infinity, ceiling: Infinity,
  })).sort((a, b) => a.note.y - b.note.y || a.note.x - b.note.x ||
    (a.note.id < b.note.id ? -1 : a.note.id > b.note.id ? 1 : 0));

  // First reserve the earliest feasible row for each paper. This leaves
  // space for neighbours when a seam removes an entire row of openings.
  const above = rows.map(() => [] as number[]);
  const active = new Set<number>();
  const tallest = rows.reduce((h, row) => Math.max(h, row.halfHeight), 0);
  for (const [i, row] of rows.entries()) {
    let floor = row.note.y - m.dy;
    for (const k of active) {
      const prev = rows[k];
      if (prev.ceiling + prev.halfHeight + 4 < row.note.y - m.dy - tallest) {
        active.delete(k);
        continue;
      }
      if (Math.abs(prev.note.x - row.note.x) >= prev.halfWidth + row.halfWidth + 4) continue;
      above[i].push(k);
      floor = Math.max(floor, prev.earliest + prev.halfHeight + row.halfHeight + 4);
    }
    row.options = candidates(row.note, layout, floor);
    row.earliest = Math.min(...row.options.map(c => c.min));
    row.ceiling = Math.max(...row.options.map(c => c.max));
    active.add(i);
  }

  // Then choose the closest usable opening, preferring a centred grip
  // and minimal vertical correction. Separated papers cannot share a slot.
  const placements = new Map<string, Placement>();
  for (let i = rows.length - 1; i >= 0; i--) {
    const { note, options, ceiling, halfHeight } = rows[i];
    let best: Candidate | undefined, y = note.y, score = Infinity;
    for (const c of options) {
      if (c.min > ceiling + 1e-6) continue;
      const center = Math.max(c.min, Math.min(c.max, ceiling, note.y));
      const cost = Math.hypot(c.distance * .45, center - note.y) + .2 * Math.abs(center - c.ideal);
      if (cost < score) { best = c; score = cost; y = center; }
    }
    if (!best) throw Error("No reachable Pegboard slot");
    const pose = fromCenter(note.x, y, width, note.height, -note.angle);
    const { ax, ay } = best;
    const clipY = ay - .13 * m.ch;
    const clip = { ax, ay, x: ax - m.cw / 2, y: clipY, w: m.cw, h: m.ch, depth: edge(pose, ax) - clipY };
    placements.set(note.id, { y, pose, clip });
    for (const k of above[i]) {
      const prev = rows[k];
      prev.ceiling = Math.min(prev.ceiling, y - halfHeight - prev.halfHeight - 4);
    }
  }
  return placements;
}

export function clipAtPose(pose: Pose, final: Pose, clip: Clip, progress: number) {
  const u = (clip.ax - final.x) / (final.w * Math.cos(angle(final.r)));
  const movingX = pose.x + u * pose.w * Math.cos(angle(pose.r));
  const t = Math.max(0, Math.min(1, progress));
  const cx = movingX + (clip.ax - movingX) * t;
  return { x: cx - clip.w / 2, y: edge(pose, cx) - clip.depth, w: clip.w, h: clip.h, opacity: t };
}
