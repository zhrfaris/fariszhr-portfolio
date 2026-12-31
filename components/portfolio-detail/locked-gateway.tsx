"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const PasscodeForm = dynamic(() => import("./passcode-form"));

// A successful server action refreshes the page tree with the scoped cookie.
// Keep only the public opening mounted until its form finishes dissolving.
export default function AccessTransition({ children, locked }: { children: ReactNode; locked: boolean }) {
  const [opening, setOpening] = useState(locked ? children : null);
  const previousScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!opening && !locked && previousScroll.current !== null) {
      const top = previousScroll.current;
      previousScroll.current = null;
      window.scrollTo({ top, behavior: "instant" });
      const frame = requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));
      return () => cancelAnimationFrame(frame);
    }
    if (locked) {
      setOpening(children);
      return;
    }
    if (!opening) return;
    previousScroll.current = window.scrollY;
    const panel = document.querySelector<HTMLElement>(".reading-gate");
    if (!panel || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setOpening(null);
      return;
    }
    const fade = panel.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(8px)" }],
      { duration: 200, easing: "ease-out", fill: "forwards" });
    fade.onfinish = () => setOpening(null);
    return () => fade.cancel();
  }, [children, locked, opening]);
  return locked ? children : opening ?? children;
}
