"use client";

import { StudioStatus } from "@/components/studio/status";

export default function StudioError({ error, reset }: {
  error: Error & { status?: number; digest?: string };
  reset: () => void;
}) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return <StudioStatus status="Offline" retry={reset} />;
  }
  if (error.status === 503 || error.digest === "503") return <StudioStatus status={503} />;
  return <StudioStatus status={500} retry={reset} />;
}
