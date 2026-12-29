import { sequence } from "./sequence";

type Point = { x: number; y: number };

// Keep the pointer inside the path of a device as it slides under the cursor.
function inCorridor(p: Point, from: Point, to: Point, width: number) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const u = ((p.x - from.x) * dx + (p.y - from.y) * dy) / (dx * dx + dy * dy || 1);
  const t = Math.max(0, Math.min(1, u));
  return Math.abs(p.x - from.x - t * dx) < width * .31 &&
    Math.abs(p.y - from.y - t * dy) < width * (.29 + .2 * t);
}

export function wireHero(page: HTMLElement, reduce: MediaQueryList, signal: AbortSignal, count: number, period: number) {
  const art = page.querySelector<HTMLButtonElement>("[data-hero]")!;
  const track = art.querySelector<HTMLElement>("[data-track]")!;
  const slots = Array.from(track.querySelectorAll<HTMLElement>("[data-device]"));
  const options = { signal };
  const masks = new Map<string, Uint8ClampedArray>();
  const animations: Animation[] = [];
  let visible = true;
  let selected: HTMLElement | undefined;
  let player: ReturnType<typeof sequence> | undefined;
  let pinned = false;
  let start: Point, target: Point, diameter = 0;

  function playback() {
    const play = !selected && !document.hidden && visible;
    for (const a of animations) {
      if (play) a.play();
      else a.pause();
    }
  }

  function setup() {
    animations.splice(0).forEach((a) => a.cancel());
    if (reduce.matches || typeof track.animate !== "function") return;
    // Two copies, one shared transform. At 30 s the second copy is exactly
    // where the first one started, including the original vertical offsets.
    const timing = { duration: 30000, delay: 1100, iterations: Infinity, fill: "both" as const };
    animations.push(track.animate([
      { transform: "translate3d(0,0,0)" },
      { transform: `translate3d(-${period}%,${period}%,0)` },
    ], timing));
    slots.forEach((slot, i) => {
      const first = i < count;
      // Fade before a device reaches the horizontal limits of the mat.
      const offset = i % count + (first ? 0 : .68);
      animations.push(slot.animate([
        { offset: 0, opacity: Number(first) },
        { offset: offset / count, opacity: Number(first) },
        { offset: Math.min(1, (offset + .32) / count), opacity: Number(!first) },
        { offset: 1, opacity: Number(!first) },
      ], timing));
    });
    playback();
  }

  function release(immediate = false) {
    if (immediate) player?.dispose();
    if (!selected) return;
    if (!immediate) player?.close();
    track.removeAttribute("data-focused");
    selected.removeAttribute("data-selected");
    for (const slot of slots) slot.style.removeProperty("transform");
    selected = undefined;
    pinned = false;
    art.setAttribute("aria-pressed", "false");
    art.style.removeProperty("cursor");
    playback();
  }

  function choose(slot: HTMLElement, pin: boolean) {
    if (slot === selected) {
      pinned = pin;
      art.setAttribute("aria-pressed", String(pin));
      return;
    }
    player?.dispose();
    const rect = art.getBoundingClientRect();
    const band = art.parentElement!.getBoundingClientRect();
    const view = slot.getBoundingClientRect();
    const frame = slot.querySelector<HTMLElement>("[data-frame]")!;
    const natural = rect.width * (slot.dataset.device === "camera" ? .444 : .464);
    diameter = Math.min(band.height * .95, natural * 1.07);
    start = { x: view.x + view.width / 2, y: view.y + view.height / 2 };
    target = { x: rect.x + rect.width / 2, y: band.y + band.height / 2 };
    selected?.removeAttribute("data-selected");
    selected = slot;
    pinned = pin;
    playback();
    track.dataset.focused = "";
    slot.dataset.selected = "";
    art.style.cursor = "pointer";
    art.setAttribute("aria-pressed", String(pin));
    // Read untransformed slot positions in the track's coordinate system.
    // This keeps keyboard changes and reversals registered during a transition.
    const belt = track.getBoundingClientRect();
    const dx = target.x - belt.x - slot.offsetLeft - slot.offsetWidth / 2;
    const dy = target.y - belt.y - slot.offsetTop - slot.offsetHeight / 2;
    const index = slots.indexOf(slot);
    slots.forEach((item, i) => {
      const gap = Math.sign(i - index) * rect.width * .105;
      const scale = i === index ? diameter / natural : 1;
      item.style.transform = `translate3d(${dx + gap}px,${dy - gap * .75}px,0) scale(${scale})`;
    });
    player = sequence(frame, true, reduce.matches);
  }

  function hit(p: Point) {
    return slots.find((slot) => {
      const image = slot.querySelector("img")!;
      const r = image.getBoundingClientRect();
      const x = Math.floor(96 * (p.x - r.x) / r.width);
      const y = Math.floor(96 * (p.y - r.y) / r.height);
      if (x < 0 || y < 0 || x >= 96 || y >= 96 || !image.naturalWidth || Number(getComputedStyle(slot).opacity) <= .2) return false;
      // Only the visible silhouette can take a hit. Ignore transparent
      // margins in front of a neighbouring device.
      let pixels = masks.get(image.src);
      if (!pixels) {
        const mask = document.createElement("canvas");
        mask.width = mask.height = 96;
        const context = mask.getContext("2d");
        if (!context) return false;
        context.drawImage(image, 0, 0, 96, 96);
        pixels = context.getImageData(0, 0, 96, 96).data;
        masks.set(image.src, pixels);
      }
      return pixels[4 * (96 * y + x) + 3] > 85;
    });
  }

  function closest(candidates: HTMLElement[]) {
    const rect = art.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    function distance(slot: HTMLElement) {
      const r = slot.getBoundingClientRect();
      return Math.abs(r.x + r.width / 2 - x);
    }
    return candidates.reduce((a, b) => distance(a) < distance(b) ? a : b);
  }

  art.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || pinned || reduce.matches) return;
    if (selected) {
      if (!inCorridor(event, start, target, diameter)) release();
    } else {
      const slot = hit(event);
      if (slot) choose(slot, false);
    }
  }, options);
  art.addEventListener("pointerleave", () => { if (!pinned) release(); }, options);
  art.addEventListener("click", (event) => {
    if (pinned) return release();
    const slot = selected || (event.detail ? hit(event) : closest(slots));
    if (slot) choose(slot, true);
  }, options);
  art.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const index = slots.indexOf(selected || closest(slots));
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + count) % count;
    choose(closest([slots[next], slots[next + count]]), true);
  }, options);
  art.addEventListener("blur", () => { release(); playback(); }, options);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") release(); }, options);
  document.addEventListener("pointerdown", (e) => { if (!art.contains(e.target as Node)) release(); }, options);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) release(true);
    playback();
  }, options);
  reduce.addEventListener("change", () => { release(true); setup(); }, options);

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) release(true);
    playback();
  });
  observer.observe(art.parentElement!);
  const size = new ResizeObserver(() => release(true));
  size.observe(art);
  setup();
  return () => {
    release(true);
    observer.disconnect();
    size.disconnect();
    animations.forEach((a) => a.cancel());
  };
}
