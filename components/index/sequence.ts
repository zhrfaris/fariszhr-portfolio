import { artwork } from "./assets";

// One WebP atlas per device. Cell 0 is the first step *after* the poster.
// Hero uses Blender frames 2–25, cards use frames 3, 5, …, 25.
export function sequence(host: HTMLElement, hero: boolean, still: boolean) {
  const count = still ? 1 : hero ? 24 : 12;
  const source = artwork(host.dataset.frame + (still ? "-open" : "-motion"));
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const controller = new AbortController();
  let bitmap: ImageBitmap | undefined;
  let timer = 0;
  let raf = 0;
  let progress = 0;
  let frame = 0;

  function dispose() {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    controller.abort();
    canvas.remove();
    bitmap?.close();
    bitmap = undefined;
  }

  function render(value: number) {
    progress = value;
    const next = Math.round(value * count);
    if (!ctx || !bitmap || next === frame) return;
    frame = next;
    if (!next) {
      canvas.remove();
      return;
    }
    const cell = next - 1;
    const size = canvas.width;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(bitmap, (cell % 4) * size, Math.floor(cell / 4) * size, size, size, 0, 0, size, size);
    if (!hero) canvas.style.transform = `scale(${1 + .23 * next / count})`;
    if (!canvas.parentNode) host.append(canvas);
  }

  function move(open: boolean) {
    cancelAnimationFrame(raf);
    const start = progress;
    const end = Number(open);
    const full = hero ? (open ? 440 : 305) : (open ? 220 : 190);
    const duration = full * Math.abs(end - start);
    if (still || !duration) {
      if (open) render(1);
      else dispose();
      return;
    }
    const t0 = performance.now();
    function tick(now: number) {
      const t = Math.min(1, Math.max(0, (now - t0) / duration));
      render(start + (end - start) * t * t * (3 - 2 * t));
      if (t < 1) raf = requestAnimationFrame(tick);
      else if (!open) dispose();
    }
    raf = requestAnimationFrame(tick);
  }

  async function load() {
    const { signal } = controller;
    try {
      const res = await fetch(source, { signal, cache: "force-cache" });
      if (!res.ok) return;
      const decoded = await createImageBitmap(await res.blob());
      if (signal.aborted) {
        decoded.close();
        return;
      }
      bitmap = decoded;
      canvas.width = canvas.height = decoded.width / (still ? 1 : 4);
      canvas.setAttribute("aria-hidden", "true");
      move(true);
    } catch {
      // A cancelled hover or an unavailable codec leaves the original image intact.
      dispose();
    }
  }

  // Skip fly-by hovers. The real poster stays visible through fetching and decoding.
  if (ctx && typeof createImageBitmap === "function") timer = window.setTimeout(load, still ? 0 : hero ? 75 : 42);
  return {
    close() {
      if (canvas.isConnected) move(false);
      else dispose();
    },
    dispose,
  };
}
