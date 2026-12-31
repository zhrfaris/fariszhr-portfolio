// Each hover WebP contains its usual square poster and a 280 px strip
// of the four isolated Blender renders. Placement uses the original 448 px
// projection. The cover, housing, board and base move only along local Z.
type Part = [sourceY: number, openY: number, height: number, closedOffset: number];
export const cuts: Record<string, Part[]> = {
  film:     [[0, 11, 51, 99],  [53, 56, 245, 39],   [300, 297, 85, -68],   [387, 379, 51, -94]],
  rotary:   [[0, 11, 54, 99],  [56, 57, 240, 39],   [298, 288, 95, -113],  [395, 366, 60, -99]],
  camera:   [[0, 23, 86, 104], [88, 100, 174, 47],  [264, 274, 91, -88],   [357, 364, 62, -92]],
  keypad:   [[0, 9, 57, 100],  [59, 52, 251, 37],   [312, 302, 80, -93],   [394, 365, 62, -98]],
  waveform: [[0, 27, 58, 99],  [60, 75, 219, 34],   [281, 295, 89, -106],  [372, 371, 58, -102]],
  pcb:      [[0, 8, 49, 101],  [51, 189, 230, -82], [283, 39, 165, 100],   [450, 401, 46, -113]],
  studio: [[0, 13, 83, 93.63], [85, 95, 162, 31.32], [249, 262, 73, -22.85], [324, 329, 104, -93.63]],
  archive: [[0, 10, 90, 112.87], [92, 95, 183, 48.97], [277, 278, 95, -68.64], [374, 374, 64, -98.91]],
  lab: [[0, 9, 133, 96.82], [135, 148, 107, 48.31], [244, 256, 80, -4.64], [326, 339, 99, -87.75]],
};

// Card renders use a wider orthographic view as the device opens.
// Match the Blender camera and the existing 1.23× card presentation.
const cardView: Record<string, number> = {
  studio: 11.13 / 6.87,
  archive: 10.685 / 6.87,
  lab: 10.25 / 6.87,
};

// The parts travel 5% past their open positions, then return once.
// Both curves have zero velocity at the turnaround, as well as at rest.
function explode(t: number) {
  if (t <= .75) return 1.05 * (1 - (1 - t / .75) ** 2);
  const u = (t - .75) / .25;
  return 1 + .05 * (1 - u * u * (3 - 2 * u));
}

export function hoverParts(host: HTMLElement, inPlace: boolean, onClosed: () => void) {
  // Hover stays in place. Tap and keyboard allow time for the focus transition.
  const openMs = inPlace ? 280 : 440;
  const closeMs = inPlace ? 140 : 195;
  const id = host.dataset.frame!;
  const parts = cuts[id];
  const view = cardView[id] ?? 1;
  const posterScale = Number(getComputedStyle(host).getPropertyValue("--poster-size")) || 1;
  const image = host.querySelector("img")!;
  // Touch devices keep the smaller poster until their first tap.
  const poster = image.naturalWidth > image.naturalHeight ? image : new Image();
  const pad = 8; // The PCB base travels past the last row at the peak.
  const canvas = document.createElement("canvas");
  canvas.width = 448;
  canvas.height = 448 + 2 * pad;
  // Extend the paint area without changing the scale or the origin.
  canvas.style.top = `-${100 * pad / 448}%`;
  canvas.style.height = `${100 * canvas.height / 448}%`;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d")!;
  ctx.translate(0, pad);
  let raf = 0;
  let progress = 0;

  function contains(x: number, y: number) {
    const [, lid, , up] = parts[0];
    const [, base, height, down] = parts[3];
    return x > .27 && x < .73 && y * 448 >= lid + up * (1 - progress)
      && y * 448 <= base + height + down * (1 - progress);
  }

  // The isolated PCB case is empty. Keep the frosted view of its board
  // registered to the rising board until it clears the window.
  function windowDetail(value: number) {
    const size = poster.naturalHeight;
    const dy = -parts[1][3] * value;
    const lift = parts[2][3] * value;
    if (dy + lift >= 162) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(139, 148 + dy);
    ctx.lineTo(275, 161 + dy);
    ctx.lineTo(275, 318 + dy);
    ctx.lineTo(139, 305 + dy);
    ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = Math.min(1, (162 - dy - lift) / 75);
    ctx.drawImage(poster, 0, 0, size, size * 305 / 448, 0, -lift, 448, 305);
    ctx.restore();
  }

  function draw(value: number) {
    progress = value;
    ctx.clearRect(0, -pad, 448, canvas.height);
    if (view !== 1) {
      // Hold framing through the overshoot. Only the components overshoot.
      const t = Math.min(1, value);
      const scale = view * (posterScale + (1.23 - posterScale) * t) / (1 + (view - 1) * t);
      canvas.style.transform = `scale(${scale})`;
    }
    paintParts(ctx, poster, id, value, id === "pcb" ? windowDetail : undefined);
    if (!canvas.parentNode) host.append(canvas);
  }

  function dispose() {
    cancelAnimationFrame(raf);
    if (poster !== image) poster.onload = poster.onerror = null;
    canvas.remove();
    onClosed();
  }

  function move(open: boolean) {
    cancelAnimationFrame(raf);
    if (!open && !progress) return dispose();
    const from = progress;
    if (open && !from) draw(.025);
    const to = Number(open);
    const duration = Math.max(90, (open ? openMs : closeMs) * Math.abs(to - from));
    const start = performance.now();
    function tick(now: number) {
      const time = Math.max(0, Math.min(1, (now - start) / duration));
      // Reversing at the peak must settle directly, without a second bounce.
      const ease = open && from < 1 ? explode(time) : 1 - (1 - time) ** 2;
      draw(Math.max(open ? .025 : 0, from + (to - from) * ease));
      if (time < 1) raf = requestAnimationFrame(tick);
      else if (!open) dispose();
    }
    raf = requestAnimationFrame(tick);
  }

  function open() {
    if (poster === image || poster.naturalWidth) return move(true);
    poster.onload = () => move(true);
    poster.onerror = dispose;
    poster.src = `/index-assets/hover/${id}.webp`;
  }

  return { open, close: () => move(false), contains, dispose };
}

export function paintParts(ctx: CanvasRenderingContext2D, poster: HTMLImageElement,
  id: string, value: number, windowDetail?: (value: number) => void) {
  const parts = cuts[id];
  const size = poster.naturalHeight;
  const view = cardView[id] ?? 1;
  // Keep the electronics behind the housing while the cover lifts.
  const top = parts[0][1] + parts[0][3] * (1 - value);
  for (let i = parts.length - 1; i >= 0; i--) {
    const [sourceY, openY, height, offset] = parts[i];
    const y = openY + offset * (1 - value);
    const hidden = Math.max(0, Math.ceil(top - y));
    if (height > hidden) {
      ctx.drawImage(poster, size, sourceY + hidden, 280, height - hidden,
        84, y + hidden, 280, height - hidden);
    }
  }
  windowDetail?.(value);
  // Blend the intact shell into the separate components at the seam.
  if (value < .19) {
    ctx.globalAlpha = 1 - value / .19;
    const side = 448 / view;
    const inset = (448 - side) / 2;
    ctx.drawImage(poster, 0, 0, size, size, inset, inset - parts[1][3] * value, side, side);
    ctx.globalAlpha = 1;
  }
}
