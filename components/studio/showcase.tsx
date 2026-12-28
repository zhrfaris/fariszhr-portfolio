"use client";

/* eslint-disable @next/next/no-img-element -- retain the original showcase crops */
import { useEffect, useRef, type PointerEvent } from "react";
import type { Job } from "@/content/experience";

type Drag = { id: number; x: number; left: number; dragging: boolean };

export function Showcase({ job }: { job: Job }) {
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    const element = track.current!;
    const mobile = window.matchMedia("(max-width:649px)");
    const sync = () => {
      element.tabIndex = mobile.matches ? 0 : -1;
    };
    sync();
    mobile.addEventListener("change", sync);
    return () => mobile.removeEventListener("change", sync);
  }, []);

  // Let touch and trackpad input keep native inertia and scroll snapping.
  function start(event: PointerEvent<HTMLDivElement>) {
    const el = event.currentTarget;
    if (
      event.pointerType !== "mouse" ||
      event.button !== 0 ||
      el.tabIndex !== 0 ||
      el.scrollWidth <= el.clientWidth
    )
      return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      left: el.scrollLeft,
      dragging: false,
    };
    el.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x;
    if (!active.dragging && Math.abs(dx) < 4) return;
    active.dragging = true;
    event.currentTarget.classList.add("is-dragging");
    event.preventDefault();
    event.currentTarget.scrollLeft = active.left - dx;
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    const el = event.currentTarget;
    el.classList.remove("is-dragging");
    if (el.hasPointerCapture(event.pointerId))
      el.releasePointerCapture(event.pointerId);
  }

  return (
    <div
      className="experience-showcase"
      role="group"
      aria-label={`Selected work at ${job.company}`}
      ref={track}
      tabIndex={0}
      onDragStart={(event) => {
        if (event.currentTarget.tabIndex === 0) event.preventDefault();
      }}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      {job.images.map(({ src, alt }) => (
        <figure key={src}>
          <img
            src={src}
            width="1482"
            height="1574"
            loading="lazy"
            decoding="async"
            alt={alt}
          />
        </figure>
      ))}
    </div>
  );
}
