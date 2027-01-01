import type { Layout } from "./model";

export type Frame = { width: number; height: number };
export type Camera = { x: number; y: number; mobile: boolean; scale?: number };
export type Area = { layout: Layout; left: number; top: number; right: number; bottom: number };

export function initialCamera(previous: Camera | null, mobile: boolean): Camera {
  if (previous?.mobile === mobile) return previous;
  return { x: mobile ? -196.5 : -795, y: mobile ? -426 : -409, mobile };
}

// Camera offsets stay in CSS pixels. Invert the very same rounded origin
// used by the compositor for viewport queries and paper culling.
export function cameraOrigin(camera: Camera, frame: Frame) {
  // A pinch can leave a half-pixel just below the tie. Normalize floating
  // point noise before rounding so a long round trip cannot move it by 1px.
  const pixel = (v: number) => Math.round(Math.round(v * 1e6) / 1e6);
  return { x: pixel(frame.width / 2 + camera.x), y: pixel(frame.height / 2 + camera.y) };
}

export function viewport(camera: Camera, frame: Frame, margin = 0): Area {
  const scale = camera.scale ?? 1;
  const { x, y } = cameraOrigin(camera, frame);
  return {
    layout: camera.mobile ? "mobile" : "desktop",
    left: Math.floor(-x / scale) - margin, top: Math.floor(-y / scale) - margin,
    right: Math.ceil((frame.width - x) / scale) + margin,
    bottom: Math.ceil((frame.height - y) / scale) + margin,
  };
}

export function zoomAt(camera: Camera, frame: Frame, factor: number, x: number, y: number): Camera {
  const previous = camera.scale ?? 1;
  const scale = Math.min(3, Math.max(0.5, previous * factor));
  const delta = 1 - scale / previous;
  return {
    ...camera, scale,
    x: camera.x + delta * (x - frame.width / 2 - camera.x),
    y: camera.y + delta * (y - frame.height / 2 - camera.y),
  };
}

// Interpolate translation and scale together so the selected world point
// travels in a straight line to the viewport centre, even after a long pan.
export function centerOn(camera: Camera, point: { x: number; y: number }, progress: number): Camera {
  const remaining = (1 - progress) ** 3;
  return {
    mobile: camera.mobile,
    x: (camera.x + point.x) * remaining - point.x,
    y: (camera.y + point.y) * remaining - point.y,
    scale: 1 + ((camera.scale ?? 1) - 1) * remaining,
  };
}

export function buffered(camera: Camera, frame: Frame) {
  return viewport(camera, frame, camera.mobile ? 360 : 480);
}

export function covers(area: Area, view: Area, reserve = 0) {
  return area.layout === view.layout &&
    area.left <= view.left - reserve && area.right >= view.right + reserve &&
    area.top <= view.top - reserve && area.bottom >= view.bottom + reserve;
}

export function parseArea(params: URLSearchParams): Area | null {
  const layout = params.get("layout");
  if (layout !== "desktop" && layout !== "mobile") return null;
  const edges = ["left", "top", "right", "bottom"].map(key => params.get(key));
  if (params.size !== 5 || !edges.every(edge => edge && /^-?\d{1,10}$/.test(edge))) return null;
  const [left, top, right, bottom] = edges.map(Number);
  // Bound the query independently of the position on the infinite canvas.
  if (right <= left || bottom <= top || right - left > 16384 || bottom - top > 16384) return null;
  return { layout, left, top, right, bottom };
}
