"use client";

import { createContext, useState, type ReactNode } from "react";

// Keep the Index dialog mounted across the public → Studio layout change.
// Other routes load neither the renderer nor its artwork through this host.
export const TransitionHost = createContext<(overlay: ReactNode) => void>(() => {});

export function IndexTransitions({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<ReactNode>(null);
  return <TransitionHost.Provider value={setOverlay}>{children}{overlay}</TransitionHost.Provider>;
}
