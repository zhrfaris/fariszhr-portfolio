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
      {/* Keep the bootstrap directly under .studio-root. Streamed Suspense
          children can execute scripts in a temporary hidden container. */}
      <StudioPreference />
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  );
}
