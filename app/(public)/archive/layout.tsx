import { headers } from "next/headers";
import type { ReactNode } from "react";
import { ArchiveStatusAssets } from "@/components/archive/status-assets";
import { media } from "@/lib/archive/release/gate";

export default async function ArchiveLayout({ children }: { children: ReactNode }) {
  // The segment error boundary can only use artwork from an authorized release.
  const release = await media(await headers());
  if (!release) return children;
  return <ArchiveStatusAssets value={{ artwork: release.journal.artwork, font: release.font }}>
    {children}
  </ArchiveStatusAssets>;
}
