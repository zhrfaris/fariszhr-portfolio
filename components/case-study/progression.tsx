"use client";

import { useEffect, useRef } from "react";

export default function Progression({
  links,
}: {
  links: { id: string; label: string }[];
}) {
  const rail = useRef<HTMLElement>(null);

  useEffect(() => {
    const anchors = Array.from(rail.current!.querySelectorAll("a"));
    const chapters = anchors.map((a) =>
      document.getElementById(a.hash.slice(1)),
    );
    const compact = matchMedia("(min-width:651px) and (max-width:1000px)");
    function syncTitles() {
      anchors.forEach((a) => {
        if (compact.matches) a.title = a.getAttribute("aria-label")!;
        else a.removeAttribute("title");
      });
    }
    let frame = 0;
    function update() {
      frame = 0;
      let current = 0;
      chapters.forEach((chapter, i) => {
        if (chapter && chapter.getBoundingClientRect().top <= 125) current = i;
      });
      if (
        scrollY > 0 &&
        scrollY + innerHeight >= document.documentElement.scrollHeight - 2
      )
        current = anchors.length - 1;
      anchors.forEach((a, i) => {
        if (i === current) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
        a.dataset.passed = String(i < current);
      });
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    // The locked document has no chapter anchors. Resolve the original
    // bookmark once when the authorized article is mounted.
    const target = location.hash && document.getElementById(location.hash.slice(1));
    if (target && target.closest(".case-study") && scrollY === 0)
      target.scrollIntoView({ behavior: "instant" });
    syncTitles();
    update();
    compact.addEventListener("change", syncTitles);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("load", schedule);
    return () => {
      cancelAnimationFrame(frame);
      compact.removeEventListener("change", syncTitles);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("load", schedule);
    };
  }, [links]);

  return (
    <nav className="toc" aria-label="Case study chapters" ref={rail}>
      {links.map(({ id, label }) => (
        <a key={id} href={"#" + id} aria-label={label}>
          <span className="nav-mark" aria-hidden="true" />
          <span className="nav-label">{label}</span>
        </a>
      ))}
    </nav>
  );
}
