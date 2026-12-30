import type { Layout } from "./model";

export type Frame = { width: number; height: number };
export type Camera = { x: number; y: number; mobile: boolean };
export type Area = { layout: Layout; left: number; top: number; right: number; bottom: number };

export function initialCamera(previous: Camera | null, mobile: boolean): Camera {
  if (previous?.mobile === mobile) return previous;
  return { x: mobile ? -196.5 : -795, y: mobile ? -426 : -409, mobile };
}

// World coordinates use the same rounded origin as the compositor.
export function viewport(camera: Camera, frame: Frame, margin = 0): Area {
  const left = -Math.round(frame.width / 2 + camera.x);
  const top = -Math.round(frame.height / 2 + camera.y);
  return {
    layout: camera.mobile ? "mobile" : "desktop",
    left: left - margin, top: top - margin,
    right: left + frame.width + margin, bottom: top + frame.height + margin,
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
