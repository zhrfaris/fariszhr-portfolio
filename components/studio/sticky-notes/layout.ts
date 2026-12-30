import type { Note, Position } from "./model";
import { positions } from "./positions";

export type Paper = Note & {
  x: number;
  y: number;
  angle: number;
  halfWidth: number;
  halfHeight: number;
};

export function bounds(width: number, height: number, angle: number) {
  const radians = angle * Math.PI / 180;
  const sin = Math.abs(Math.sin(radians));
  const cos = Math.abs(Math.cos(radians));
  return {
    halfWidth: (width * cos + height * sin) / 2,
    halfHeight: (height * cos + width * sin) / 2,
  };
}

type Box = Omit<Paper, keyof Note | "angle">;

export function overlaps(a: Box, b: Box) {
  return Math.abs(a.x - b.x) < a.halfWidth + b.halfWidth + 4 &&
    Math.abs(a.y - b.y) < a.halfHeight + b.halfHeight + 4;
}

// Jump to the same seed as the Phase 1 ring iterator without replaying every
// preceding candidate. Four draws per location, including the sign of rotation.
function ringPosition(index: number, mobile: boolean): Position {
  const [cx, cy, dx, dy] = mobile ? [196, 426, 190, 180] : [795, 409, 270, 246];
  const ring = Math.floor((1 + Math.sqrt(1 + index)) / 2);
  const i = index - 4 * ring * (ring - 1);
  const side = Math.floor(i / (2 * ring));
  const offset = (i % (2 * ring)) - ring;
  const x = [offset, ring, -offset, -ring][side];
  const y = [-ring, offset, ring, -offset][side];
  let seed = 1649;
  let a = 1664525, b = 1013904223;
  for (let steps = index * 4; steps; steps = Math.floor(steps / 2)) {
    if (steps % 2) seed = (Math.imul(seed, a) + b) >>> 0;
    b = Math.imul(a + 1, b);
    a = Math.imul(a, a);
  }
  const jitter = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296 - 0.5;
  };
  return [
    Math.round(cx + x * dx + jitter() * dx * 0.13),
    Math.round(cy + y * dy + jitter() * dy * 0.13),
    Math.round((jitter() > 0 ? 1 : -1) * (4 + jitter() * 4) * 10) / 10,
  ];
}

export function positionAt(index: number, mobile: boolean): Position {
  return positions[index]?.[mobile ? "mobile" : "desktop"] ??
    ringPosition(index - positions.length, mobile);
}

// Offline Phase 1 path. Keep DOM measurements and the original fallback order.
export function arrange(notes: Note[], heights: number[], mobile: boolean): Paper[] {
  const papers: Paper[] = [];
  let ringIndex = 0;
  notes.forEach(({ name, message }, i) => {
    let slot = i < positions.length ? i : positions.length + ringIndex++;
    while (true) {
      const [x, y, angle] = positionAt(slot, mobile);
      const paper = { name, message, x, y, angle, ...bounds(mobile ? 158 : 212, heights[i], angle) };
      if (!papers.some(other => overlaps(paper, other))) {
        papers.push(paper);
        break;
      }
      slot = positions.length + ringIndex++;
    }
  });
  return papers;
}
