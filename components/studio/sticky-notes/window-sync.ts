import type { PlacedNote } from "./model";
import { fetchNotes } from "./store";
import { buffered, covers, viewport, type Area, type Camera, type Frame } from "./viewport";

// Keep one complete snapshot during a read. Replacing it atomically removes
// moderated papers and avoids retaining every region ever visited.
export function syncWindow(
  initial: Area | null,
  publish: (notes: PlacedNote[]) => void,
  reportFailure?: (failed: boolean) => void,
) {
  let loaded = initial;
  let target: Area | undefined;
  let pending: AbortController | undefined;
  let timer: number | undefined;
  let nextRead = 0;
  let view: Area | undefined;
  let desired: Area | undefined;

  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
    pending?.abort();
    pending = undefined;
    target = undefined;
  }

  async function read() {
    timer = undefined;
    if (!desired || document.hidden) return;
    const area = target = desired;
    const controller = pending = new AbortController();
    nextRead = performance.now() + 140;
    try {
      const notes = await fetchNotes(area, controller.signal);
      // The browser may have received a response just before cancellation.
      if (pending !== controller || !view || !covers(area, view)) return;
      loaded = area;
      reportFailure?.(false);
      publish(notes);
    } catch {
      // Leave the last successful snapshot intact. Movement, focus or a
      // restored connection can trigger a new attempt after the bounded retry.
      if (pending === controller) {
        nextRead = performance.now() + 1000;
        reportFailure?.(true);
      }
    } finally {
      if (pending === controller) {
        pending = undefined;
        target = undefined;
      }
    }
  }

  function move(camera: Camera, frame: Frame) {
    view = viewport(camera, frame);
    desired = buffered(camera, frame);
    if (target && covers(target, view)) return;
    if (target) cancel();
    if (loaded && covers(loaded, view, 128)) {
      if (timer !== undefined) cancel();
      return;
    }
    // Coalesce input bursts, always sampling the most recent camera.
    if (timer === undefined && !document.hidden) {
      const delay = Math.max(0, nextRead - performance.now());
      if (delay) timer = window.setTimeout(read, delay);
      else void read();
    }
  }

  function resume() {
    if (document.hidden) {
      cancel();
      return;
    }
    if (!desired || pending) return;
    // focus, visibilitychange and pageshow can fire together.
    loaded = null;
    window.clearTimeout(timer);
    timer = window.setTimeout(read, 45);
  }

  window.addEventListener("focus", resume);
  window.addEventListener("online", resume);
  window.addEventListener("pageshow", resume);
  document.addEventListener("visibilitychange", resume);
  return {
    move,
    retry: resume,
    dispose() {
      cancel();
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    },
  };
}
