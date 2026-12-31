import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
  type MutableRefObject, type PointerEvent, type KeyboardEvent,
} from "react";
import { bounds, type Paper } from "./layout";
import { buffered, cameraOrigin, initialCamera, zoomAt, type Area, type Camera, type Frame } from "./viewport";
import { syncWindow } from "./window-sync";
import { HallGhosts } from "../paper-ghosts";
import { ThemePicker } from "../theme";
import { Tabs } from "./tabs";
import type { Note, PlacedNote } from "./model";
import { dismiss } from "./motion";
import styles from "./notes.module.css";

type Point = { x: number; y: number };

type RenderPaper = Paper & { id: string };

type Props = {
  opening: Area | null;
  onRead: (notes: PlacedNote[]) => void;
  visitors: PlacedNote[];
  camera: MutableRefObject<Camera | null>;
  placing: string | null;
  back: () => void;
  write: () => void;
};

// Batch DOM writes and reads, then remove the measuring copies. Use the
// browser's own font fallback, line wrapping and emoji metrics for both fields.
function measure(root: HTMLElement, notes: Note[], cache: Map<Note, number>) {
  const missing = notes.filter(note => !cache.has(note));
  const fragment = document.createDocumentFragment();
  const copies = missing.map(note => {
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
  copies.forEach((element, i) => cache.set(missing[i], element.getBoundingClientRect().height));
  root.replaceChildren();
  return notes.map(note => cache.get(note)!);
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

function stick(element: HTMLElement, paper: Paper, frame: Frame, camera: Camera) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const mobile = camera.mobile;
  const travel = (dx: number, dy: number, angle: number, scale: number) =>
    `translate(${dx}px, ${dy}px) rotate(${angle}deg) scale(${scale})`;
  const x = -camera.x - paper.x;
  const y = -camera.y - paper.y + (mobile ? -frame.height * 0.094 : -8);
  const start = travel(x, y, 3.2, mobile ? 1.78 : 1.53);
  const contact = travel(mobile ? -1 : -11, mobile ? -2 : -19, paper.angle - (mobile ? 0.85 : 1), mobile ? 1.037 : 1.055);
  element.animate([
    { transform: start, offset: 0, easing: "cubic-bezier(.34,.03,.18,1)" },
    { transform: contact, offset: 390 / 565 },
    { transform: contact, offset: 400 / 565, easing: "cubic-bezier(.23,.72,.28,1)" },
    { transform: travel(0, 0, paper.angle, 1), offset: 1 },
  ], { delay: 120, duration: 565, fill: "backwards" });
}

export function Hall({ opening, onRead, visitors, camera, placing, write, back }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const measuring = useRef<HTMLDivElement>(null);
  const newest = useRef<HTMLDivElement>(null);
  const fontsReady = useRef(false);
  const [frame, setFrame] = useState<Frame>({ width: innerWidth, height: innerHeight });
  const mobile = frame.width < 650;
  const [papers, setPapers] = useState<RenderPaper[]>([]);
  const [offset, setOffset] = useState<Camera>({ x: 0, y: 0, mobile });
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

  // A queued pan uses the previous frame dimensions. The next layout
  // effect repaints the latest camera using the resized surface instead.
  useLayoutEffect(() => () => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
  }, [frame]);


  useLayoutEffect(() => {
    let cancelled = false;
    async function prepare() {
      // Subsequent window swaps and resizes need no extra font-loading turn.
      if (!fontsReady.current) {
        await Promise.all([400, 500].map(weight => document.fonts.load(weight + " 16px Geist")));
        if (cancelled) return;
        fontsReady.current = true;
      }
      const arranged: RenderPaper[] = visitors.map(({ id, name, message, desktop, mobile: small }) => {
        const { x, y, angle, height } = mobile ? small : desktop;
        return { id, name, message, x, y, angle, ...bounds(mobile ? 158 : 212, height, angle) };
      });
      const adding = placing !== latest.current && arranged.find(paper => paper.id === placing);
      latest.current = placing;
      if (adding) {
        // The reservation may exceed the rendered height. Frame the actual
        // paper without changing either stored position.
        const [height] = measure(measuring.current!, [adding], new Map());
        const actual = { ...adding, ...bounds(mobile ? 158 : 212, height, adding.angle) };
        camera.current = landing(actual, frame, mobile);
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

  useLayoutEffect(() => {
    if (!pending.current || !newest.current || !camera.current) return;
    pending.current = false;
    const paper = papers.find(item => item.id === placing);
    if (paper) stick(newest.current, paper, frame, camera.current);
  }, [papers, camera, frame, placing]);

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
    tile(pegboard.current, 80, 80);
    tile(grid.current, 120, 120, mobile ? 12 : 98);
    if (mobile) {
      tile(cork.current, 280, 280);
      tile(grain.current, 557, 287);
      tile(micro.current, 557, 287);
    } else if (cork.current) {
      // Cache all three desktop textures on a single moving surface. Rebase
      // in whole 280px cork repeats, preserving the grain's independent phase.
      const width = 840, height = 560;
      tile(cork.current, width, height);
      const dx = Math.ceil(x / (width * scale)) * width % 557;
      const dy = Math.ceil(y / (height * scale)) * height % 287;
      cork.current.style.backgroundPosition = `${dx}px ${dy}px, ${dx}px ${dy}px, 0 0`;
    }
    const cameraTransform = transform(x, y);
    ghosts.current?.style.setProperty("--ghost-camera", cameraTransform);
    if (world.current) world.current.style.transform = cameraTransform;
  }, [frame, mobile]);

  useLayoutEffect(() => {
    if (camera.current) paint(camera.current);
  }, [offset, camera, paint]);

  const pan = useCallback((dx: number, dy: number, factor = 1, anchor?: Point) => {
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
  }, [camera, frame, paint]);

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
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.dataset.drag = "true";
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = pointers.current;
    const last = active.get(event.pointerId);
    if (!last) return;
    const x = event.clientX, y = event.clientY;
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
    pointers.current.delete(event.pointerId);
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
    dismiss(dialog.current!, back, 180);
  }

  const scale = offset.scale ?? 1;
  const { x: originX, y: originY } = cameraOrigin(offset, frame);
  return (
    <dialog data-studio="" ref={dialog} className={styles.hall} aria-labelledby="hall-title"
      onCancel={event => { event.preventDefault(); returnHome(); }}>
      <div ref={canvas} className={styles.canvas} tabIndex={0} aria-label="Notes canvas"
        role="region" onKeyDown={onKey} onPointerDown={start} onPointerMove={move}
        onLostPointerCapture={end}>
        <div ref={grid} className={styles.grid} />
        <div className="studio-cork" aria-hidden="true">
          <div className={styles.texture} ref={cork} />
          {mobile && <>
            <div className={styles.texture} ref={grain} />
            <div className={styles.texture} ref={micro} />
          </>}
          <span ref={ghosts} aria-hidden="true" className="hall-ghosts">
            <HallGhosts area={buffered(offset, frame)} />
          </span>
          <span className={`${styles.texture} studio-pegboard`} ref={pegboard} />
        </div>
        <div ref={world} className={styles.world}>
          {papers.map(paper => {
            const x = originX + paper.x * scale;
            const y = originY + paper.y * scale;
            const mx = (paper.halfWidth + 80) * scale;
            const my = (paper.halfHeight + 80) * scale;
            if (x < -mx || x > frame.width + mx || y < -my || y > frame.height + my) return null;
            return (
              <div key={paper.id} className={styles.position} style={{ left: paper.x, top: paper.y }}>
                <div className={styles.angle} ref={paper.id === placing ? newest : undefined}
                  style={{ transform: `rotate(${paper.angle}deg)` }}>
                  <article className={styles.paper}>
                    <p>{paper.message}</p>
                    {paper.name && <span>{paper.name}</span>}
                  </article>
                </div>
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
        <button type="button" onClick={returnHome}>Back to The Studio</button>
      </header>
      {readFailed && (
        <span className={styles.loadError} role="alert">
          Some notes didn’t load. <button type="button" onClick={() => reader.current?.retry()}>Try again</button>
        </span>
      )}
      <Tabs write={write} />
      <ThemePicker location="hall" />
    </dialog>
  );
}
