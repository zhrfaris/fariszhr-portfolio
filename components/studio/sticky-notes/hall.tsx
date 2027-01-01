import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type MutableRefObject, type PointerEvent, type KeyboardEvent,
} from "react";
import { bounds, type Paper } from "./layout";
import { buffered, cameraOrigin, centerOn, initialCamera, zoomAt, type Area, type Camera, type Frame } from "./viewport";
import { syncWindow } from "./window-sync";
import { Pegboard } from "../pegboard";
import { clipAtPose, fromCenter, placeNotes, type Clip } from "./pegboard";
import { HallGhosts } from "../paper-ghosts";
import { ThemePicker } from "../theme";
import { Tabs } from "./tabs";
import type { Note, PlacedNote } from "./model";
import { dismiss, enterHall, transferLead } from "./motion";
import styles from "./notes.module.css";

type Point = { x: number; y: number };

type RenderPaper = Paper & { id: string; pose: ReturnType<typeof fromCenter>; clip: Clip };

type Props = {
  opening: Area | null;
  onEntered?: () => void;
  onRead: (notes: PlacedNote[]) => void;
  visitors: PlacedNote[];
  camera: MutableRefObject<Camera | null>;
  placing: string | null;
  back: () => void;
  write: (trigger: HTMLButtonElement) => void;
};

// Batch DOM writes and reads, then remove the measuring copies. Use the
// browser's own font fallback, line wrapping and emoji metrics for both fields.
function measure(root: HTMLElement, notes: Note[]) {
  const fragment = document.createDocumentFragment();
  const copies = notes.map(note => {
    const paper = document.createElement("div");
    paper.className = styles.paper;
    const text = document.createElement("p");
    text.textContent = note.message;
    paper.append(text);
    if (note.name) {
      const author = document.createElement("span");
      author.textContent = note.name;
      paper.append(author);
    }
    fragment.append(paper);
    return paper;
  });
  root.append(fragment);
  const heights = copies.map(element => element.getBoundingClientRect().height);
  root.replaceChildren();
  return heights;
}

function landing(paper: Paper, frame: Frame, mobile: boolean) {
  const ideal = mobile ? { x: frame.width / 2 + 93.5, y: 685.84 }
    : { x: frame.width / 2 + 403, y: frame.height / 2 + 115 };
  const above = mobile ? 86 : 138;
  const below = 86;
  const x = Math.min(ideal.x, frame.width - paper.halfWidth - 18);
  const y = Math.min(ideal.y, frame.height - paper.halfHeight - below);
  return {
    x: x - frame.width / 2 - paper.x,
    y: (y - paper.halfHeight > above ? y : frame.height / 2) - frame.height / 2 - paper.y,
    mobile,
  };
}

// Shadow triples from motion.json: blur, vertical offset, alpha.
const matDesktop = [[[5.8752, 3.06, 0.03024], [21.0528, 13.2804, 0.1248]], [[2.2788, 1.5192, 0.072], [7.596, 5.13996, 0.1504]], [[2.4, 1.6, 0.072], [8, 5.6, 0.16]]];
const matMobile = [[[6.8352, 3.56, 0.03024], [24.4928, 15.4504, 0.1248]], [[2.23992, 1.49328, 0.072], [7.4664, 5.05226, 0.1504]], [[2.4, 1.6, 0.072], [8, 5.6, 0.16]]];
const honeyDesktop = [[[7.5888, 4.2075, 0.1596], [28.9476, 21.3435, 0.3276]], [[2.94345, 2.0889, 0.38], [10.4445, 8.26065, 0.3948]], [[3.1, 2.2, 0.38], [11, 9, 0.42]]];
const honeyMobile = [[[8.8288, 4.895, 0.1596], [33.6776, 24.831, 0.3276]], [[2.89323, 2.05326, 0.38], [10.2663, 8.11971, 0.3948]], [[3.1, 2.2, 0.38], [11, 9, 0.42]]];

// Match the paper, both jaws and the two shadow lobes on one timeline.
function stick(element: HTMLElement, paper: RenderPaper, frame: Frame, camera: Camera, lead = 0) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const { mobile } = camera;
  const { pose, clip, angle, x, y } = paper;
  const start = { dx: -camera.x - x, dy: -camera.y - y + (mobile ? -frame.height * .094 : -8),
    rotation: 3.2, scale: mobile ? 1.78 : 1.53 };
  const contact = { dx: mobile ? -1 : -11, dy: mobile ? -2 : -19,
    rotation: angle - (mobile ? .85 : 1), scale: mobile ? 1.037 : 1.055 };
  const end = { dx: 0, dy: 0, rotation: angle, scale: 1 };
  const travel = "cubic-bezier(.30,.04,.26,.91)";
  const settle = "cubic-bezier(.22,.68,.32,1)";
  const timing = { delay: lead + 120, duration: 810, fill: "backwards" } as const;
  const steps = [
    { offset: 0, easing: travel }, { offset: 560 / 810 },
    { offset: 570 / 810, easing: settle }, { offset: 1 },
  ];
  const poses = [start, contact, contact, end];
  element.animate(poses.map(({ dx, dy, rotation, scale }, i) => ({
    ...steps[i], transform: `translate(${dx}px, ${dy}px) rotate(${rotation}deg) scale(${scale})`,
  })), timing);
  const mat = document.querySelector('.studio-root[data-surface="cutting-mat"]');
  const shadows = mat ? (mobile ? matMobile : matDesktop) : (mobile ? honeyMobile : honeyDesktop);
  element.querySelector("article")!.animate(steps.map((step, i) => {
    const [[blur, dy, alpha], [soft, y2, a2]] = shadows[[0, 1, 1, 2][i]];
    return { ...step, boxShadow:
      `${mat ? 1.6 : 0}px ${y2}px ${soft}px rgba(${mat ? "37,50,38" : "24,10,2"},${a2}), ` +
      `0 ${dy}px ${blur}px rgba(${mat ? "31,37,27" : "27,12,3"},${alpha})` };
  }), timing);

  // Sample only the moving paper. The incoming clip interpolates its grip
  // along the tilted edge. Once in contact its x is locked to the slot.
  const frames = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    const mix = (key: keyof typeof start) => start[key] + (contact[key] - start[key]) * t;
    const moving = fromCenter(x + mix("dx"), y + mix("dy"), pose.w * mix("scale"), pose.h * mix("scale"), -mix("rotation"));
    const point = clipAtPose(moving, pose, clip, t);
    return { transform: `translate(${point.x - clip.x}px, ${point.y - clip.y}px)`, opacity: 0 };
  });
  for (const jaw of element.parentElement!.querySelectorAll("[data-jaw]")) {
    jaw.animate(frames, { delay: lead + 120, duration: 560, easing: travel, fill: "backwards" });
    const grip = { ...frames[32], opacity: 1 };
    jaw.animate([grip, grip, { transform: "translate(0, 0)", opacity: 1 }]
      .map((key, i) => ({ ...key, offset: [0, .04, 1][i], easing: settle })), { delay: lead + 680, duration: 250 });
  }
}

export function Hall({ opening, onEntered, onRead, visitors, camera, placing, write, back }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [fromHome] = useState(!!onEntered);
  const firstWindow = useRef(fromHome ? visitors : null);
  const transition = useRef<(() => void) | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const measuring = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const fontsReady = useRef(false);
  const [frame, setFrame] = useState<Frame>({ width: innerWidth, height: innerHeight });
  const mobile = frame.width < 650;
  const [papers, setPapers] = useState<RenderPaper[]>([]);
  const [offset, setOffset] = useState<Camera>({ x: 0, y: 0, mobile });
  const panels = useRef<HTMLDivElement>(null);
  const honeyGrain = useRef<HTMLDivElement>(null);
  const honeyMicro = useRef<HTMLDivElement>(null);
  const prepared = useRef<{ notes: PlacedNote[]; mobile: boolean; items: RenderPaper[] } | null>(null);
  const cork = useRef<HTMLDivElement>(null);
  const ghosts = useRef<HTMLSpanElement>(null);
  const pegboard = useRef<HTMLSpanElement>(null);
  const grain = useRef<HTMLDivElement>(null);
  const micro = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const latest = useRef<string | null>(null);
  const pointers = useRef(new Map<number, Point>());
  const raf = useRef(0);
  const flight = useRef(0);
  const tap = useRef<(Point & { id: string }) | null>(null);
  const stopCentering = useCallback(() => {
    cancelAnimationFrame(flight.current);
    flight.current = 0;
    tap.current = null;
  }, []);
  const [readFailed, setReadFailed] = useState(false);
  const reader = useRef<ReturnType<typeof syncWindow> | null>(null);

  useLayoutEffect(() => {
    // A successful attachment supersedes every read from the prior camera.
    const current = reader.current = syncWindow(opening, onRead, setReadFailed);
    return () => {
      current.dispose();
      reader.current = null;
    };
  }, [opening, onRead, placing]);

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const surface = canvas.current!;
    modal.showModal();
    surface.focus({ preventScroll: true });
    const observer = new ResizeObserver(() => {
      const width = surface.clientWidth, height = surface.clientHeight;
      setFrame(old => old.width === width && old.height === height ? old : { width, height });
    });
    observer.observe(surface);
    return () => {
      observer.disconnect();
      modal.close();
    };
  }, []);

  useLayoutEffect(() => () => {
    transition.current?.();
    transition.current = null;
  }, [onEntered]);

  // A queued pan uses the previous frame dimensions. The next layout
  // effect repaints the latest camera using the resized surface instead.
  useLayoutEffect(() => () => {
    stopCentering();
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, [frame, stopCentering]);

  useLayoutEffect(() => {
    let cancelled = false;
    async function prepare() {
      // Subsequent window swaps and resizes need no extra font-loading turn.
      if (!fontsReady.current) {
        await Promise.allSettled([400, 500].map(weight => document.fonts.load(weight + " 16px Geist")));
        if (cancelled) return;
        fontsReady.current = true;
      }
      // The reader supplies a bounded world window. Measure only when that
      // window or the width class changes, never for camera or theme updates.
      if (prepared.current?.notes !== visitors || prepared.current.mobile !== mobile) {
        const width = mobile ? 158 : 212;
        const heights = measure(measuring.current!, visitors);
        const items = visitors.map(({ id, name, message, desktop, mobile: small }, i) => {
          const { x, y, angle } = mobile ? small : desktop;
          return { id, name, message, x, y, angle, height: heights[i] };
        });
        const placements = placeNotes(items, mobile ? "mobile" : "desktop");
        prepared.current = {
          notes: visitors, mobile,
          items: items.map(item => ({
            ...item, ...placements.get(item.id)!, ...bounds(width, item.height, item.angle),
          })),
        };
      }
      const arranged = prepared.current.items;
      const adding = placing !== latest.current && arranged.find(paper => paper.id === placing);
      latest.current = placing;
      if (adding) {
        camera.current = landing(adding, frame, mobile);
        pending.current = true;
      } else if (camera.current?.mobile !== mobile) {
        camera.current = initialCamera(camera.current, mobile);
      }
      reader.current?.move(camera.current, frame);
      setOffset(camera.current);
      setPapers(arranged);
    }
    void prepare();
    return () => { cancelled = true; };
  }, [visitors, mobile, placing, frame, camera]);

  // Keep each texture within one repeat of the viewport, even very far
  // from the origin. Only the translations change during normal panning.
  const paint = useCallback((point: Camera) => {
    const { x, y } = cameraOrigin(point, frame);
    const scale = point.scale ?? 1;
    const transform = (dx: number, dy: number) =>
      `translate(${dx}px, ${dy}px)` + (scale === 1 ? "" : ` scale(${scale})`);
    const tile = (layer: HTMLElement | null, width: number, height: number, phase = 0) => {
      if (!layer) return;
      const wrap = (v: number, period: number) => v - Math.ceil(v / period) * period;
      layer.style.width = Math.ceil(frame.width / scale) + width + 1 + "px";
      layer.style.height = Math.ceil(frame.height / scale) + height + 1 + "px";
      layer.style.transform = transform(wrap(x, width * scale), wrap(y + phase * scale, height * scale));
    };
    tile(panels.current, mobile ? 640 : 1368, mobile ? 1008 : 1216);
    tile(honeyGrain.current, 557, 287);
    tile(honeyMicro.current, 557, 287);
    tile(pegboard.current, 80, 80);
    tile(grid.current, 120, 120, mobile ? 12 : 98);
    tile(micro.current, 557, 287);
    if (mobile) {
      tile(cork.current, 280, 280);
      tile(grain.current, 557, 287);
    } else if (cork.current) {
      // Cache the desktop cork and fine grain on a single moving surface. Rebase
      // in whole 280px cork repeats, preserving the grain's independent phase.
      const width = 840, height = 560;
      tile(cork.current, width, height);
      const dx = Math.ceil(x / (width * scale)) * width % 557;
      const dy = Math.ceil(y / (height * scale)) * height % 287;
      cork.current.style.backgroundPosition = `${dx}px ${dy}px, 0 0`;
    }
    const cameraTransform = transform(x, y);
    ghosts.current?.style.setProperty("--ghost-camera", cameraTransform);
    if (world.current) world.current.style.transform = cameraTransform;
  }, [frame, mobile]);

  useLayoutEffect(() => {
    if (camera.current) paint(camera.current);
  }, [offset, camera, paint]);

  // A slow window read must not hold up a confirmed attachment. Bring in
  // the surrounding notes together if they arrive after the board appears.
  useLayoutEffect(() => {
    if (!firstWindow.current || prepared.current?.items !== papers ||
        prepared.current.notes === firstWindow.current) return;
    firstWindow.current = null;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const position of world.current!.children) {
      if (position !== newest.current?.parentElement) {
        position.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 190, easing: "ease-out" });
      }
    }
  }, [papers]);

  // Reveal only after the final camera, board phase and measured paper have
  // been painted together. The saved note remains keyed across window reads.
  useLayoutEffect(() => {
    if (!pending.current || !camera.current) return;
    if (!newest.current) {
      if (papers === prepared.current?.items && onEntered) {
        onEntered();
      }
      return;
    }
    const paper = papers.find(item => item.id === placing);
    if (!paper) return;
    pending.current = false;
    stick(newest.current, paper, frame, camera.current, onEntered ? transferLead : 0);
    if (onEntered) transition.current = enterHall(dialog.current!, newest.current, onEntered);
  }, [papers, camera, frame, placing, onEntered]);

  function centerPaper(paper: RenderPaper) {
    stopCentering();
    const start = camera.current;
    if (!start) return;
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    const started = performance.now();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now: number) => {
      const progress = reduced ? 1 : Math.min(1, Math.max(0, now - started) / 410);
      const point = centerOn(start, paper, progress);
      camera.current = point;
      setOffset(point);
      flight.current = progress < 1 ? requestAnimationFrame(step) : 0;
      if (!flight.current) reader.current?.move(point, frame);
    };
    step(started);
  }

  const pan = useCallback((dx: number, dy: number, factor = 1, anchor?: Point) => {
    stopCentering();
    const previous = camera.current;
    if (!previous) return;
    const next = anchor ? zoomAt(previous, frame, factor, anchor.x, anchor.y) : previous;
    camera.current = { ...next, x: next.x + dx, y: next.y + dy };
    if (!raf.current) {
      raf.current = requestAnimationFrame(() => {
        raf.current = 0;
        const point = camera.current!;
        paint(point);
        reader.current?.move(point, frame);
        const threshold = 72 * (point.scale ?? 1);
        setOffset(old => old.scale !== point.scale || Math.abs(old.x - point.x) > threshold ||
          Math.abs(old.y - point.y) > threshold ? point : old);
      });
    }
  }, [camera, frame, paint, stopCentering]);

  useEffect(() => {
    const surface = canvas.current!;
    function scroll(event: WheelEvent) {
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? surface.clientHeight : 1;
      if (event.ctrlKey || event.metaKey) {
        pan(0, 0, Math.exp(-event.deltaY * units * 0.005), { x: event.clientX, y: event.clientY });
      } else if (event.shiftKey && !event.deltaX) pan(-event.deltaY * units, 0);
      else pan(-event.deltaX * units, -event.deltaY * units);
    }
    surface.addEventListener("wheel", scroll, { passive: false });
    return () => surface.removeEventListener("wheel", scroll);
  }, [pan]);

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    stopCentering();
    const id = (event.target as Element).closest<HTMLElement>("[data-note]")?.dataset.note;
    if (id && !pointers.current.size) tap.current = { id, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.dataset.drag = "true";
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    const last = active.get(event.pointerId);
    if (!last) return;
    const x = event.clientX, y = event.clientY;
    // Ignore touch jitter until the gesture becomes a drag. The first
    // pan still includes the distance from the original pointer down.
    if (tap.current && Math.hypot(x - tap.current.x, y - tap.current.y) < 6) return;
    const other = [...active.values()].find(p => p !== last);
    if (other) {
      const distance = Math.hypot(last.x - other.x, last.y - other.y);
      if (distance > 0) {
        pan((x - last.x) / 2, (y - last.y) / 2, Math.hypot(x - other.x, y - other.y) / distance,
          { x: (last.x + other.x) / 2, y: (last.y + other.y) / 2 });
      }
    } else pan(x - last.x, y - last.y);
    active.set(event.pointerId, { x, y });
  }

  function end(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const press = tap.current;
    tap.current = null;
    if (press && event.type === "pointerup" && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6) {
      const paper = papers.find(item => item.id === press.id);
      if (paper) centerPaper(paper);
    }
    if (!pointers.current.size) delete event.currentTarget.dataset.drag;
  }

  function onKey(event: KeyboardEvent) {
    const delta: Record<string, [number, number]> = {
      ArrowDown: [0, -72], ArrowUp: [0, 72], ArrowRight: [-72, 0], ArrowLeft: [72, 0],
    };
    if (delta[event.key]) {
      event.preventDefault();
      pan(...delta[event.key]);
    }
  }

  function returnHome() {
    stopCentering();
    if (onEntered) {
      transition.current?.();
      transition.current = null;
      back();
    } else dismiss(dialog.current!, back, 180);
  }

  const scale = offset.scale ?? 1;
  const { x: originX, y: originY } = cameraOrigin(offset, frame);
  return (
    <dialog data-studio="" ref={dialog} className={styles.hall} aria-labelledby="hall-title"
      data-transfer={fromHome || undefined} style={{ opacity: onEntered ? 0 : undefined }}
      onCancel={event => { event.preventDefault(); returnHome(); }}>
      <div ref={canvas} className={styles.canvas} tabIndex={0} aria-label="Notes canvas"
        role="region" onKeyDown={onKey} onPointerDown={start} onPointerMove={move}
        onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
        <div ref={grid} className={styles.grid} />
        <div className="studio-cork" aria-hidden="true">
          <div className={styles.texture} ref={cork} />
          {mobile && <div className={styles.texture} ref={grain} />}
          <div className={styles.texture} ref={micro} />
          <span ref={ghosts} aria-hidden="true" className="hall-ghosts">
            <HallGhosts area={buffered(offset, frame)} />
          </span>
          <span className={`${styles.texture} studio-pegboard`} ref={pegboard} />
        </div>
        <Pegboard layers={{ panels, grain: honeyGrain, micro: honeyMicro }} />
        <div ref={world} className={styles.world}>
          {papers.map(paper => {
            const x = originX + paper.x * scale;
            const y = originY + paper.y * scale;
            const mx = (paper.halfWidth + 80) * scale;
            const my = (paper.halfHeight + 80) * scale;
            if (x < -mx || x > frame.width + mx || y < -my || y > frame.height + my) return null;
            const centered = scale === 1 && Math.abs(x - frame.width / 2) <= .5 && Math.abs(y - frame.height / 2) <= .5;
            const { clip } = paper;
            const jaw = { left: clip.x - paper.x + paper.pose.w / 2, top: clip.y - paper.y + paper.pose.h / 2,
              width: clip.w, height: clip.h };
            return (
              <div key={paper.id} className={styles.position} style={{ left: paper.x, top: paper.y }}>
                <span className={styles.rear} style={jaw} data-jaw="rear" aria-hidden="true" />
                <div className={styles.angle} ref={paper.id === placing ? newest : undefined}
                  style={{ transform: `rotate(${paper.angle}deg)` }}>
                  <article className={styles.paper} data-note={paper.id} data-centered={centered || undefined}>
                    <button type="button" className={styles.centerNote}
                      tabIndex={x < 0 || x > frame.width || y < 0 || y > frame.height ? -1 : 0}
                      aria-label={`Center note${paper.name ? " from " + paper.name : ""}: ${paper.message}`}
                      onClick={event => { if (event.detail === 0) centerPaper(paper); }} />
                    <p>{paper.message}</p>
                    {paper.name && <span>{paper.name}</span>}
                  </article>
                </div>
                <span className={styles.front} style={jaw} data-jaw="front" aria-hidden="true" />
              </div>
            );
          })}
        </div>
      </div>
      <div ref={measuring} className={styles.measure} aria-hidden="true" />
      <div className={styles.contrast} />
      <div className="studio-lamp" aria-hidden="true" />
      <header className={styles.heading}>
        <h2 id="hall-title">Hall of Notes</h2>
        <button type="button" onClick={returnHome}>Back to home</button>
      </header>
      {readFailed && (
        <span className={styles.loadError} role="alert">
          Some notes didn’t load. <button type="button" onClick={() => reader.current?.retry()}>Try again</button>
        </span>
      )}
      <Tabs write={trigger => { stopCentering(); write(trigger); }} />
      <ThemePicker location="hall" />
    </dialog>
  );
}
