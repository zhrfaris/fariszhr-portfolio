import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { flushSync } from "react-dom";

type Drag = {
  id: number;
  x: number;
  y: number;
  dx: number;
  step: number;
  buffered: boolean;
  axis?: "x" | "y";
};

export const offsets = [-2, -1, 0, 1, 2];
const center = offsets.indexOf(0);
const mobile = () => matchMedia("(max-width: 650px)").matches;
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const translate = (x: number) => `translateX(${x}px)`;

export function usePhotoNavigation(initial: number, count: number) {
  const [index, setIndex] = useState(initial);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const animation = useRef<Animation | null>(null);
  const queued = useRef<-1 | 1 | null>(null);
  const wrap = useCallback((i: number) => (i + count) % count, [count]);

  // Measure the rendered print and gutter, including fractional pixels on resize.
  function step() {
    const row = track.current!;
    return row.children[center + 1].getBoundingClientRect().left - row.children[center].getBoundingClientRect().left;
  }

  const move = useCallback(function advance(direction: -1 | 0 | 1, dx = 0) {
    const row = track.current;
    if (!row || row.closest('[role="dialog"][data-state="closed"]')) return;
    if (drag.current && !drag.current.buffered) return;
    // Keep only the latest intent. A reversal replaces a pending forward step.
    if (animation.current) {
      if (direction) queued.current = direction;
      return;
    }
    const slide = mobile();
    const from = slide ? dx + direction * step() : 0;
    row.style.transform = "";

    // Rebase the three live prints before paint, including at the circular seam.
    if (direction) flushSync(() => setIndex(current => wrap(current + direction)));
    if (reduced()) return;
    if (slide && from) {
      animation.current = row.animate(
        [{ transform: translate(from) }, { transform: translate(0) }],
        { duration: 300, easing: "ease-out" },
      );
    } else if (!slide && direction) {
      const outgoing = row.children[center - direction];
      outgoing.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 200 });
      animation.current = row.children[center].animate(
        [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" },
      );
    }
    const active = animation.current;
    if (active) active.onfinish = () => {
      animation.current = null;
      const next = queued.current;
      queued.current = null;
      if (next) advance(next);
    };
  }, [wrap]);

  function finish(event: PointerEvent, cancel: boolean) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    drag.current = null;
    if (gesture.axis !== "x") return;
    const dx = gesture.dx;
    const commit = !cancel && mobile() && Math.abs(dx) >= Math.min(64, step() * .16);
    move(commit ? (dx < 0 ? 1 : -1) : 0, gesture.buffered ? 0 : dx);
  }

  function onPointerDown(event: PointerEvent) {
    if (!mobile() || event.button !== 0 || !event.isPrimary || drag.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    // A second swipe can request a step without fighting the moving track.
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY,
      dx: 0, step: step(), buffered: !!animation.current };
  }

  function onPointerMove(event: PointerEvent) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.axis && Math.hypot(dx, dy) >= 6) {
      gesture.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (gesture.axis !== "x") return;
    const limit = gesture.step;
    gesture.dx = Math.max(-limit, Math.min(limit, dx));
    if (!gesture.buffered) track.current!.style.transform = translate(gesture.dx);
  }

  // A click on the print can move focus to the dialog itself.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey || event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && event.target.matches("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        move(event.key === "ArrowRight" ? 1 : -1);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [move]);

  return {
    index, track, move, wrap,
    gestures: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event: PointerEvent) => finish(event, false),
      onPointerCancel: (event: PointerEvent) => finish(event, true),
      onLostPointerCapture: (event: PointerEvent) => finish(event, true),
    },
  };
}
