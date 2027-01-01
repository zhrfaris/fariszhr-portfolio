import type { Layout } from "./model";

// Figma 2439475853411618331, pegboard.mjs. Coordinates are in the
// unpanned board, angles CCW, x/y the rotated upper-left corner.
export const layouts = {
  desktop: { sx: 281.52, sy: -103, w: 684, h: 608, dx: 38, dy: 38, parity: 0, cw: 14, ch: 40 },
  mobile: { sx: 195.02, sy: 215, w: 320, h: 504, dx: 32, dy: 42, parity: 1, cw: 11.06, ch: 31.6 },
};
type Face = typeof layouts.desktop;
type Pose = { x: number; y: number; w: number; h: number; r: number };
export type Clip = Omit<Pose, "r"> & { ax: number; ay: number; depth: number; mode: "slot" | "hook" | "hidden" };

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

export function clipFor(paper: Pose, layout: Layout, origin = { sx: layouts[layout].sx, sy: layouts[layout].sy },
  occupied?: Set<string>): Clip | null {
  const m = layouts[layout];
  const { sx, sy } = origin;
  const { x, y, w, h, r } = paper;
  if (![x, y, w, h, r, sx, sy].every(Number.isFinite) || w <= 0 || h <= 0 || Math.abs(r) >= 45)
    throw Error("Invalid paper geometry");
  const half = w * .395, mid = x + w * .5 * Math.cos(angle(r));
  const cy = edge(paper, mid), tilt = half * Math.abs(Math.tan(angle(r)));
  const lo = Math.floor((mid - half - sx) / m.w), hi = Math.floor((mid + half - sx) / m.w);
  const top = Math.floor((cy - tilt - .53 * m.ch - sy) / m.h);
  const bottom = Math.floor((cy + tilt + .78 * h - sy) / m.h);
  let best: Clip | null = null, lowest = Infinity;
  for (let j = top; j <= bottom; j++) for (let i = lo; i <= hi; i++) {
    for (const [u, v] of local[layout]) {
      const ax = sx + i * m.w + u, ay = sy + j * m.h + v, dx = Math.abs(ax - mid);
      if (dx > half) continue;
      const line = edge(paper, ax), gap = line - ay;
      const direct = gap >= -1 && gap <= .53 * m.ch;
      if (!direct && (gap > -11 || gap < -.78 * h)) continue;
      const score = direct ? .58 * dx + 1.25 * Math.abs(gap - .28 * m.ch) : 31 + .52 * dx + .31 * Math.abs(gap);
      if (score >= lowest || occupied?.has(`${ax},${ay}`)) continue;
      lowest = score;
      const ty = direct ? Math.min(ay - .18 * m.ch, line - .36 * m.ch) : line - .45 * m.ch;
      best = { ax, ay, mode: direct ? "slot" : "hidden", x: ax - m.cw / 2, y: ty, w: m.cw, h: m.ch, depth: line - ty };
    }
  }
  return best;
}

// A concealed mount may sit immediately below an exposed slot on the
// same axis. Use that slot when the rear hook can reach it without moving
// the jaws or crossing a seam. Never invent a hole in the panel margin.
function exposedMount(clip: Clip, layout: Layout, occupied: Set<string>): Clip {
  if (clip.mode !== "hidden") return clip;
  const { sy, h, dy, ch } = layouts[layout];
  const panelTop = sy + Math.floor((clip.ay - sy) / h) * h;
  const reach = .35 * ch;
  for (let ay = clip.ay - 2 * dy; ay >= panelTop + dy && ay >= clip.y - reach; ay -= 2 * dy) {
    if (ay <= clip.y && !occupied.has(`${clip.ax},${ay}`)) {
      return { ...clip, mode: "hook", ay };
    }
  }
  return clip;
}

export function mounts(notes: { id: string; pose: Pose }[], layout: Layout) {
  const occupied = new Set<string>();
  const clips = new Map<string, Clip>();
  const { cw, ch } = layouts[layout];
  // Reserve in stable ID order independently of API pagination and paint order.
  for (const { id, pose } of [...notes].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const candidate = clipFor(pose, layout, undefined, occupied);
    if (candidate) {
      const clip = exposedMount(candidate, layout, occupied);
      occupied.add(`${clip.ax},${clip.ay}`);
      clips.set(id, clip);
    } else {
      const ax = pose.x + pose.w * .5 * Math.cos(angle(pose.r));
      const line = edge(pose, ax), depth = ch * .45;
      clips.set(id, { ax, ay: line + 6, depth, x: ax - cw / 2, y: line - depth, w: cw, h: ch, mode: "hidden" });
    }
  }
  return clips;
}

export function clipAtPose(pose: Pose, final: Pose, clip: Clip, progress: number) {
  const u = (clip.ax - final.x) / (final.w * Math.cos(angle(final.r)));
  const movingX = pose.x + u * pose.w * Math.cos(angle(pose.r));
  const t = Math.max(0, Math.min(1, progress));
  const cx = movingX + (clip.ax - movingX) * t;
  return { x: cx - clip.w / 2, y: edge(pose, cx) - clip.depth, w: clip.w, h: clip.h, opacity: t };
}
