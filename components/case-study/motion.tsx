"use client";

import { useEffect, useRef } from "react";

type Render = (near: boolean, active: boolean) => void;
type Mount = (
  element: HTMLElement,
  scene: string,
  select: () => void,
  expand: () => void,
) => Render;

// Keep the approved player and its scene assets under the same access policy as the
// article. The observer belongs to this route, including on client navigation.
export function DashboardMotion({ src }: { src: string }) {
  const marker = useRef<HTMLTemplateElement>(null);
  useEffect(() => {
    const article = marker.current!.closest(".case-study")!;
    const demos = article.querySelectorAll<HTMLElement>("[data-atlas-demo]");
    const renders = new Map<HTMLElement, Render>();
    const near = new Set<HTMLElement>();
    const controller = new AbortController();
    const { signal } = controller;
    let expanded: HTMLElement | undefined;
    let frame = 0;

    function select(current?: HTMLElement) {
      for (const [el, render] of renders)
        render(near.has(el) || el === expanded, el === current);
    }
    function update() {
      frame = 0;
      let closest = expanded;
      let distance = Infinity;
      if (!expanded) {
        for (const el of near) {
          const { top, bottom, height } = el.getBoundingClientRect();
          const visible = Math.min(innerHeight, bottom) - Math.max(0, top);
          if (visible < Math.min(innerHeight, height) * 0.48) continue;
          const d = Math.abs(top + bottom - innerHeight);
          if (d < distance) {
            closest = el;
            distance = d;
          }
        }
      }
      select(closest);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    function setup(el: HTMLElement, mount: Mount) {
      if (signal.aborted || renders.has(el)) return;
      const target = el.querySelector<HTMLElement>(".atlas-mount")!;
      const dialog = el.querySelector("dialog")!;
      const focus = () =>
        target
          .querySelector<HTMLElement>(".atlas-expand")
          ?.focus({ preventScroll: true });
      dialog.addEventListener(
        "close",
        () => {
          expanded = undefined;
          el.insertBefore(target, dialog);
          focus();
          schedule();
        },
        { signal },
      );
      dialog.addEventListener(
        "click",
        (e) => {
          if (e.target === dialog) dialog.close();
        },
        { signal },
      );
      const expand = () => {
        if (dialog.open) return dialog.close();
        expanded = el;
        dialog.append(target);
        dialog.showModal();
        select(el);
        focus();
      };
      renders.set(
        el,
        mount(target, el.dataset.atlasDemo!, () => select(el), expand),
      );
      schedule();
    }
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (!entry.isIntersecting) near.delete(el);
          else {
            near.add(el);
            if (!renders.has(el))
              import(/* webpackIgnore: true */ src)
                .then(({ mount }) => setup(el, mount))
                .catch(() => {
                  /* Leave the supplied still visible. */
                });
          }
        }
        schedule();
      },
      { rootMargin: "460px 0px" },
    );
    const resize = new ResizeObserver(schedule);
    resize.observe(document.body);
    demos.forEach((el) => observer.observe(el));
    for (const name of ["scroll", "scrollend", "resize", "pageshow"])
      window.addEventListener(name, schedule, { signal, passive: true });
    return () => {
      controller.abort();
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      renders.forEach((render) => render(false, false));
    };
  }, [src]);
  return <template ref={marker} />;
}

export function Walkthrough({
  alt,
  ...props
}: {
  src: string;
  poster: string;
  width: number;
  height: number;
  alt: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current!;
    const stills = () => video.parentElement!.classList.add("is-unavailable");
    if (video.error || !video.canPlayType("video/mp4")) return stills();
    video.addEventListener("error", stills);
    if (!window.IntersectionObserver)
      return () => video.removeEventListener("error", stills);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let ratio = 0,
      timer = 0;
    let manualPause = false,
      manualPlay = false,
      autoStarting = false,
      pausing = false;
    const ready = () => !document.hidden && ratio >= 0.5;
    function stop() {
      if (!video.paused) {
        pausing = true;
        video.pause();
      }
    }
    function update() {
      clearTimeout(timer);
      if (!ready()) {
        stop();
        if (
          !ratio &&
          !manualPause &&
          !manualPlay &&
          !reduced.matches &&
          video.currentTime
        )
          video.currentTime = 0;
        return;
      }
      if (reduced.matches || manualPause || !video.paused) return;
      timer = window.setTimeout(async () => {
        if (!ready() || reduced.matches || manualPause || !video.paused) return;
        autoStarting = true;
        try {
          await video.play();
        } catch {
          autoStarting = false;
        }
      }, 450);
    }
    function play() {
      manualPlay = !autoStarting;
      manualPause = autoStarting = false;
      clearTimeout(timer);
      if (!manualPlay && (!ready() || reduced.matches)) stop();
    }
    function pause() {
      if (pausing) {
        pausing = false;
        return;
      }
      manualPause = true;
      manualPlay = false;
      clearTimeout(timer);
    }
    function preference() {
      if (reduced.matches && !manualPlay) stop();
      update();
    }
    const observer = new IntersectionObserver(
      (entries) => {
        ratio = entries[entries.length - 1].intersectionRatio;
        update();
      },
      { threshold: [0, 0.01, 0.5] },
    );
    video.addEventListener("play", play);
    video.addEventListener("pause", pause);
    observer.observe(video);
    document.addEventListener("visibilitychange", update);
    reduced.addEventListener("change", preference);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      video.removeEventListener("error", stills);
      video.removeEventListener("play", play);
      video.removeEventListener("pause", pause);
      document.removeEventListener("visibilitychange", update);
      reduced.removeEventListener("change", preference);
      stop();
    };
  }, [props.src]);
  return (
    <video
      ref={ref}
      aria-label={alt}
      controls
      muted
      playsInline
      loop
      preload="none"
      {...props}
    />
  );
}
