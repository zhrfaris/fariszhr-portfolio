"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";

const MissingStudioPage = dynamic(() => import("./missing"), { ssr: false });

const subscribe = () => () => {};

// Keep Next's actual static 404 response. A catch-all under the root loading
// boundary would start streaming a 200 before it reached notFound().
export function NotFoundScope({ children }: { children: ReactNode }) {
  const path = usePathname();
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  return mounted && /^\/(studio|experience|professional-experience)\//.test(path)
    ? <MissingStudioPage /> : children;
}
