"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { Journal, Plate } from "./photo-journal";
import PhotoViewer from "./photo-viewer";
import styles from "./journal.module.css";

type Props = {
  artwork: Journal["artwork"];
  photos: Plate[];
  delivery?: Journal["delivery"];
  navigation: ReactNode;
  children: ReactNode;
};

export function useArchiveTheme(artwork: Props["artwork"]) {
  const { switches } = artwork;
  const [dark, setDark] = useState(false);
  useEffect(() => {
    if (location.pathname === "/archive" && location.hash === "#dark") setDark(true);
  }, []);
  const switching = useRef(false);

  async function toggle(button: HTMLButtonElement) {
    if (switching.current) return;
    const update = () => setDark(value => !value);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !document.startViewTransition) {
      update();
      return;
    }

    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = Math.ceil(Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)));
    const circle = (r: number) => `circle(${r}px at ${x}px ${y}px)`;
    // First aperture is 920px on the 1440 × 1024 artboard. End at the farthest corner.
    const middle = radius * (920 / Math.hypot(1332, 964));
    switching.current = true;
    const transition = document.startViewTransition(() => flushSync(update));
    try {
      await transition.ready;
      document.documentElement.animate([
        { clipPath: circle(1), easing: "cubic-bezier(.32,0,.69,.45)" },
        { clipPath: circle(middle), offset: 230 / 560, easing: "cubic-bezier(.37,.12,.65,1)" },
        { clipPath: circle(radius) },
      ], { duration: 560, pseudoElement: "::view-transition-new(root)" });
    } catch {
      // A hidden tab or viewport resize may skip the effect. The theme still updates.
      transition.skipTransition();
    } finally {
      await transition.finished;
      switching.current = false;
    }
  }

  const themeSwitch = (
    <button type="button" role="switch" aria-label="Dark mode" aria-checked={dark}
      className={styles.toggle} onClick={event => toggle(event.currentTarget)}>
      <Image unoptimized loading="eager" src={switches.light} alt="" width={74} height={42} className={styles.light} />
      <Image unoptimized loading="eager" src={switches.dark} alt="" width={72} height={40} className={styles.dark} />
    </button>
  );

  return { dark, themeSwitch };
}

export default function ArchiveTheme({ artwork, photos, navigation, children, delivery }: Props) {
  const { dark, themeSwitch } = useArchiveTheme(artwork);
  return (
    <div id="top" className={styles.journal} data-archive-theme={dark ? "dark" : "light"}>
      <PhotoViewer delivery={delivery} photos={photos} artwork={artwork} themeSwitch={themeSwitch}>
        <header className={styles.header}>
          <nav aria-label="The Archive" className={styles.nav}>
            {navigation}
            {themeSwitch}
          </nav>
        </header>
        {children}
      </PhotoViewer>
    </div>
  );
}
