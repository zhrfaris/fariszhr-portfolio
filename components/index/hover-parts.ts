// Each hover WebP contains its usual square poster and a 280 px strip
// of the four isolated Blender renders. Placement uses the original 448 px
// projection. The cover, housing, board and base move only along local Z.
type Part = [sourceY: number, openY: number, height: number, closedOffset: number];
const cuts: Record<string, Part[]> = {
  film:     [[0, 11, 51, 99],  [53, 56, 245, 39],   [300, 297, 85, -68],   [387, 379, 51, -94]],
  rotary:   [[0, 11, 54, 99],  [56, 57, 240, 39],   [298, 288, 95, -113],  [395, 366, 60, -99]],
  camera:   [[0, 23, 86, 104], [88, 100, 174, 47],  [264, 274, 91, -88],   [357, 364, 62, -92]],
  keypad:   [[0, 9, 57, 100],  [59, 52, 251, 37],   [312, 302, 80, -93],   [394, 365, 62, -98]],
  waveform: [[0, 27, 58, 99],  [60, 75, 219, 34],   [281, 295, 89, -106],  [372, 371, 58, -102]],
  pcb:      [[0, 8, 49, 101],  [51, 189, 230, -82], [283, 39, 165, 100],   [450, 401, 46, -113]],
};

export function hoverParts(host: HTMLElement, onClosed: () => void) {
  const id = host.dataset.frame!;
  const parts = cuts[id];
  const poster = host.querySelector("img")!;
  const size = poster.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 448;
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d")!;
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
    ctx.clearRect(0, 0, 448, 448);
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
    if (id === "pcb") windowDetail(value);
    // Blend the intact shell into the separate components at the seam.
    if (value < .19) {
      ctx.globalAlpha = 1 - value / .19;
      ctx.drawImage(poster, 0, 0, size, size, 0, -parts[1][3] * value, 448, 448);
      ctx.globalAlpha = 1;
    }
    if (!canvas.parentNode) host.append(canvas);
  }

  function dispose() {
    cancelAnimationFrame(raf);
    canvas.remove();
    onClosed();
  }

  function move(open: boolean) {
    cancelAnimationFrame(raf);
    if (open && !progress) draw(.025);
    const from = progress;
    const to = Number(open);
    const duration = Math.max(65, (open ? 340 : 195) * Math.abs(to - from));
    const start = performance.now();
    function tick(now: number) {
      const time = Math.max(0, Math.min(1, (now - start) / duration));
      const ease = 1 - (1 - time) ** 2;
      draw(from + (to - from) * ease);
      if (time < 1) raf = requestAnimationFrame(tick);
      else if (!open) dispose();
    }
    raf = requestAnimationFrame(tick);
  }

  return { open: () => move(true), close: () => move(false), contains, dispose };
}
