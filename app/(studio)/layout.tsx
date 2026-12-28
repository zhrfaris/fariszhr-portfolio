import type { ReactNode } from "react";
import "./studio.css";

// Keep native scrolling outside the public Lenis and landing layouts.
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className="studio-root"
      data-profile="black"
      data-mat="green-yellow"
      data-paper="rounded"
    >
      {children}
    </div>
  );
}
