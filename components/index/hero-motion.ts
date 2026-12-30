import { hoverParts } from "./hover-parts";
import { sequence } from "./sequence";

type Point = { x: number; y: number };

export function wireHero(page: HTMLElement, reduce: MediaQueryList, signal: AbortSignal, count: number, period: number) {
  const art = page.querySelector<HTMLButtonElement>("[data-hero]")!;
  const track = art.querySelector<HTMLElement>("[data-track]")!;
  const slots = Array.from(track.querySelectorAll<HTMLElement>("[data-device]"));
  const options = { signal };
  const masks = new Map<string, Uint8ClampedArray>();
  const animations: Animation[] = [];
  const hovers = new Map<HTMLElement, ReturnType<typeof hoverParts>>();
  let visible = true;
  let selected: HTMLElement | undefined;
  let player: Pick<ReturnType<typeof sequence>, "close" | "dispose"> | undefined;
  let pinned = false;
  let mouseDown = false;
  let contactCheck = 0;

  // A failed hover sheet should still show the regular assembled image.
  for (const image of track.querySelectorAll<HTMLImageElement>("picture img")) {
    const fallback = () => image.parentElement?.querySelector("source")?.remove();
    image.addEventListener("error", fallback, options);
    if (image.complete && !image.naturalWidth) fallback();
  }

  function playback() {
    const play = !selected && !hovers.size && !document.hidden && visible;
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
    cancelAnimationFrame(contactCheck);
    if (immediate) {
      player?.dispose();
      hovers.forEach((animation) => animation.dispose());
    }
    if (!selected) return;
    if (!immediate) player?.close();
    player = undefined;
    track.removeAttribute("data-focused");
    selected.removeAttribute("data-selected");
    for (const slot of slots) slot.style.removeProperty("transform");
    selected = undefined;
    pinned = false;
    art.setAttribute("aria-pressed", "false");
    art.style.removeProperty("cursor");
    playback();
  }

  function choose(slot: HTMLElement, pin: boolean, pointer = false) {
    cancelAnimationFrame(contactCheck);
    if (slot === selected) {
      pinned = pin;
      art.setAttribute("aria-pressed", String(pin));
      return;
    }
    if (pointer && selected && hovers.has(selected)) player?.close();
    else player?.dispose();
    if (!pointer) hovers.forEach((animation) => animation.dispose());
    selected?.removeAttribute("data-selected");
    selected = slot;
    pinned = pin;
    playback();
    slot.dataset.selected = "";
    art.style.cursor = "pointer";
    art.setAttribute("aria-pressed", String(pin));
    const frame = slot.querySelector<HTMLElement>("[data-frame]")!;
    if (pointer) {
      // The entire strip freezes in place. A new hit can reverse an
      // unfinished close without resetting the previous part positions.
      const image = frame.querySelector("img")!;
      if (image.naturalWidth > image.naturalHeight) {
        const animation = hovers.get(slot) || hoverParts(frame, () => {
          hovers.delete(slot);
          if (!selected) playback();
        });
        hovers.set(slot, animation);
        animation.open();
        player = animation;
      } else {
        player = sequence(frame, true, reduce.matches);
      }
      return;
    }

    // Touch and keyboard keep the full-height inspection view so controls
    // can still reveal devices that are mostly offscreen at the loop edges.
    track.dataset.focused = "";
    const rect = art.getBoundingClientRect();
    const band = art.parentElement!.getBoundingClientRect();
    const natural = rect.width * (slot.dataset.device === "camera" ? .444 : .464);
    const diameter = Math.min(band.height * .95, natural * 1.07);
    const target = { x: rect.x + rect.width / 2, y: band.y + band.height / 2 };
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
      if (x < 0 || y < 0 || x >= 96 || y >= 96 || !image.complete || !image.naturalWidth || Number(getComputedStyle(slot).opacity) <= .2) return false;
      // Only the visible silhouette can take a hit. Ignore transparent
      // margins in front of a neighbouring device.
      let pixels = masks.get(image.currentSrc);
      if (!pixels) {
        const mask = document.createElement("canvas");
        mask.width = mask.height = 96;
        const context = mask.getContext("2d");
        if (!context) return false;
        context.drawImage(image, 0, 0, image.naturalHeight, image.naturalHeight, 0, 0, 96, 96);
        pixels = context.getImageData(0, 0, 96, 96).data;
        masks.set(image.currentSrc, pixels);
      }
      if (pixels[4 * (96 * y + x) + 3] > 85) return true;
      // Keep the active stack open across the small gaps between its parts.
      return slot === selected && hovers.get(slot)?.contains(x / 96, y / 96);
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

  function follow(point: Point) {
    const slot = hit(point);
    if (slot) {
      if (slot !== selected) choose(slot, false, true);
      return;
    }
    if (selected) release();
    // The loop can also bring an object under a stationary mouse.
    if (visible && animations.length) contactCheck = requestAnimationFrame(() => follow(point));
  }

  art.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || pinned || reduce.matches) return;
    cancelAnimationFrame(contactCheck);
    follow({ x: event.clientX, y: event.clientY });
  }, options);
  art.addEventListener("pointerleave", () => { if (!pinned) release(); }, options);
  // WebKit can report a touch-generated click as a mouse click.
  art.addEventListener("pointerdown", (event) => {
    mouseDown = event.pointerType === "mouse";
  }, options);
  art.addEventListener("click", (event) => {
    if (pinned) return release();
    const slot = selected || (event.detail ? hit(event) : closest(slots));
    if (slot) choose(slot, true, !!event.detail && mouseDown && !reduce.matches);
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
