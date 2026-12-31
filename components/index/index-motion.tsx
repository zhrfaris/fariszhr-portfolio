"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { heroDevices, period } from "./assets";
import { hoverParts } from "./hover-parts";
import { sequence } from "./sequence";
import { useIndexNavigation } from "./navigation";
import { wireHero } from "./hero-motion";

export function IndexMotion({ className, children }: { className: string; children: ReactNode }) {
  const navigate = useIndexNavigation();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = root.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const hover = matchMedia("(width > 740px) and (hover: hover) and (pointer: fine)");
    const controller = new AbortController();
    const options = { signal: controller.signal };
    // A failed hover sheet should still show the regular assembled image.
    for (const image of page.querySelectorAll<HTMLImageElement>("picture img")) {
      const fallback = () => image.parentElement?.querySelector("source")?.remove();
      image.addEventListener("error", fallback, options);
      if (image.complete && !image.naturalWidth) fallback();
    }

    const cleanups = [wireHero(page, reduce, options.signal, heroDevices.length, period)];
    for (const card of page.querySelectorAll<HTMLAnchorElement>("nav a")) {
      const host = card.querySelector<HTMLElement>("[data-frame]")!;
      let parts: ReturnType<typeof hoverParts> | undefined;
      let fallback: ReturnType<typeof sequence> | undefined;
      let open = false;
      function update() {
        const active = card.matches(":focus-visible") || (hover.matches && card.matches(":hover"));
        if (active === open) return;
        open = active;
        if (!active) {
          parts?.close();
          fallback?.close();
        } else if (!reduce.matches && host.querySelector("source")) {
          // A quick re-entry reverses the current motion without a jump.
          parts ??= hoverParts(host, true, () => { parts = undefined; });
          parts.open();
        } else {
          fallback?.dispose();
          fallback = sequence(host, false, reduce.matches);
        }
      }
      function reset() {
        open = false;
        parts?.dispose();
        fallback?.dispose();
        fallback = undefined;
      }
      for (const event of ["pointerenter", "pointerleave", "focus", "blur"]) card.addEventListener(event, update, options);
      reduce.addEventListener("change", reset, options);
      hover.addEventListener("change", reset, options);
      document.addEventListener("visibilitychange", reset, options);
      cleanups.push(reset);
    }
    return () => {
      controller.abort();
      cleanups.forEach((fn) => fn());
    };
  }, []);
  return <div onClickCapture={navigate} ref={root} className={className}>{children}</div>;
}
