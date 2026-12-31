"use client";

import { useContext } from "react";
import { ArchiveAssets } from "@/components/archive/status-assets";
import { ArchiveStatus, type ArchiveStatusCode } from "@/components/archive/archive-status";

function statusOf(error: Error & { status?: number }): ArchiveStatusCode {
  switch (error.status) {
    case 400: case 403: case 404: case 410: case 429:
    case 500: case 502: case 503: case 504:
      return error.status;
    default:
      return typeof navigator !== "undefined" && !navigator.onLine ? "offline" : 500;
  }
}

export default function ArchiveError({ error, reset }: { error: Error; reset: () => void }) {
  const assets = useContext(ArchiveAssets);
  if (!assets) throw error;
  return <>
    <style>{`@font-face{font-family:"Archive Inter";font-weight:100 900;font-display:swap;src:url("${assets.font}") format("woff2")}`}</style>
    <ArchiveStatus code={statusOf(error)} artwork={assets.artwork} retry={reset} />
  </>;
}
