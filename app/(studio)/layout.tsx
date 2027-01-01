import { Suspense, type ReactNode } from "react";
import { StudioPreference } from "@/components/studio/theme";
import "./studio.css";
import "./materials.css";
import "./pegboard.css";

// Keep native scrolling outside the public Lenis and landing layouts.
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <div
      className="studio-root"
      data-profile="black"
      data-mat="green-yellow"
      data-paper="rounded"
      suppressHydrationWarning
    >
      {/* Hydrate the shell before resolving the theme and page chunks together. */}
      <Suspense fallback={null}>
        <StudioPreference />
        {children}
      </Suspense>
    </div>
  );
}
