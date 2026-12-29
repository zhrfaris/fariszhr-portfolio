"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { heroDevices, period } from "./assets";
import { sequence } from "./sequence";
import { wireHero } from "./hero-motion";

export function IndexMotion({ className, children }: { className: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = root.current!;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const hover = matchMedia("(width > 740px) and (hover: hover) and (pointer: fine)");
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const cleanups = [wireHero(page, reduce, options.signal, heroDevices.length, period)];
    for (const card of page.querySelectorAll<HTMLAnchorElement>("nav a")) {
      const host = card.querySelector<HTMLElement>("[data-frame]")!;
      let animation: ReturnType<typeof sequence> | undefined;
      let open = false;
      function update() {
        const active = card.matches(":focus-visible") || (hover.matches && card.matches(":hover"));
        if (active === open) return;
        open = active;
        if (active) {
          animation?.dispose();
          animation = sequence(host, false, reduce.matches);
        } else animation?.close();
      }
      function reset() {
        open = false;
        animation?.dispose();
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
  return <div ref={root} className={className}>{children}</div>;
}
