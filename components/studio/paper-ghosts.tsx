import type { CSSProperties } from "react";
import design from "./paper-ghosts.json";
import type { Area } from "./sticky-notes/viewport";

type Blend = "multiply" | "screen";
type Row = [number, number, number, number, number, number, Blend, number, number, number];
const { surfaces, ghost } = design;
const fx = ghost.fxAt1x;
// Figma exports layer blur as half its design value for CSS blur().
const blur = (radius: number, scale: number) => `${radius * scale / 2}px`;

// Figma's first matrix row maps normalized coordinates to gradient position.
// CSS spans the full projection of the box, so remap the stops to that length.
function gradient(name: Blend | "edge", width: number, height: number) {
  const { gradientTransform: [[a, b, c]], stops } = ghost.gradients[name];
  const angle = Math.atan2(a / width, -b / height);
  const colors = stops.map(([position, color, alpha]) =>
    `rgb(from ${color} r g b / ${alpha}) ${100 * (Number(position) - c) / (a + b)}%`);
  return `linear-gradient(${angle}rad,${colors.join(",")})`;
}

function prepare(row: Row) {
  const [x, y, width, height, angle, group, blend, opacity, edge, scale] = row;
  const stroke = fx.edge.stroke * scale;
  const radians = angle * Math.PI / 180;
  const dx = -height * Math.sin(radians), dy = width * Math.sin(radians);
  const style = {
    "--ghost-size": `${width}px`,
    "--ghost-height": `${height}px`,
    "--ghost-angle": `${angle}deg`,
    "--exposure": gradient(blend, width, height),
    "--blend": blend,
    "--exposure-alpha": group * opacity,
    "--exposure-radius": `${fx.exposure.radius * scale}px`,
    "--exposure-blur": blur(fx.exposure.figmaLayerBlur, scale),
    "--edge": gradient("edge", width + 2 * stroke, height + 2 * stroke),
    "--edge-width": `${stroke}px`,
    "--edge-alpha": group * edge,
    "--edge-blur": blur(fx.edge.figmaLayerBlur, scale),
  } as CSSProperties;
  return {
    x, y, style,
    left: x + Math.min(0, dx), right: x + Math.max(0, dx) + width * Math.cos(radians),
    top: y + Math.min(0, dy), bottom: y + Math.max(0, dy) + height * Math.cos(radians),
  };
}

function prepareSurface<T extends typeof surfaces[keyof typeof surfaces]>(surface: T) {
  return { ...surface, marks: (surface.rows as Row[]).map(prepare) };
}
const home = [prepareSurface(surfaces.homeDesktop), prepareSurface(surfaces.homeMobile)];
const hall = { desktop: prepareSurface(surfaces.hallDesktop), mobile: prepareSurface(surfaces.hallMobile) };

function mark(style: CSSProperties, key: string, x: string, y: string) {
  return <span key={key} className="paper-ghost" style={{
    ...style, "--ghost-x": x, "--ghost-y": y,
  } as CSSProperties}><i /><i /></span>;
}

// One composition per breakpoint. The narrow board scrolls with the content.
export function HomeGhosts() {
  return home.map(({ boxXYWH: [, , width], marks }, index) => (
    <span key={index} aria-hidden="true" className={index ? "ghosts-mobile" : "ghosts-desktop"}>
      {marks.map(({ x, y, style }, i) => mark(style, String(i), `${100 * x / width}%`, `${y}px`))}
    </span>
  ));
}

// Coordinates already include the Hall box origin. Only add whole periods.
// The camera moves these same keyed marks between buffered viewport updates.
export function HallGhosts({ area }: { area: Area }) {
  const { marks, repeatXY: [w, h] } = hall[area.layout];
  return marks.flatMap(({ x, y, style, left, right, top, bottom }, i) => {
    const copies = [];
    for (let u = Math.ceil((area.left - right) / w); u <= (area.right - left) / w; u++) {
      for (let v = Math.ceil((area.top - bottom) / h); v <= (area.bottom - top) / h; v++) {
        copies.push(mark(style, `${i}:${u}:${v}`, `${x + u * w}px`, `${y + v * h}px`));
      }
    }
    return copies;
  });
}
