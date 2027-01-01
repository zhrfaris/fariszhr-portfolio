import { paintParts } from "./hover-parts";

export type Device = "studio" | "archive" | "lab";

// Handoff curves.mjs. Infinity holds the device open while the route resolves.
function travel(ms: number, settle: number) {
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const u = clamp((ms - 160) / 560);
  const v = clamp((ms - settle) / 480);
  const open = 3 * (1-u)**2 * u * .87 + 3 * (1-u) * u*u * 1.183 + u**3;
  return open * (1 - v*v * (3 - 2*v));
}

export function animateLoader(canvas: HTMLCanvasElement, id: Device, ready: () => boolean,
  waiting: () => void, finish: () => void) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  const image = new Image();
  canvas.style.backgroundImage = `url(/index-assets/v1/${id}.webp)`;
  image.src = `/index-assets/hover/${id}.webp`;
  const start = performance.now();
  let frame = 0, last = -1, settle = Infinity, progress = .68;
  let announced = false;
  function cycle(now: number) {
    const ms = Math.max(0, now - start);
    if (settle === Infinity && ready()) settle = Math.max(ms, 1360);
    if (reduced.matches && settle !== Infinity) return finish();
    if (settle === Infinity && ms >= 2000 && !announced) {
      announced = true;
      waiting();
    }
    const value = reduced.matches ? 1 : travel(ms, settle);
    if (image.naturalWidth && last !== value) {
      canvas.style.backgroundImage = "none";
      ctx.clearRect(0, 0, 448, 448);
      paintParts(ctx, image, id, value);
      last = value;
    }
    if (!reduced.matches) {
      if (ms <= 1360) progress = ms / 2000;
      else if (settle === 1360) progress = .68;
      else if (ms < settle) progress = .38 + .3 * Math.cos(Math.PI * (ms - 1360) / 900);
      const x = progress + (1 - progress) * Math.max(0, Math.min(1, (ms - settle) / 640));
      canvas.parentElement!.style.setProperty("--run", `${201 * x}px`);
    }
    if (ms >= settle + 640) finish();
    else frame = requestAnimationFrame(cycle);
  }
  cycle(start);
  return () => cancelAnimationFrame(frame);
}
