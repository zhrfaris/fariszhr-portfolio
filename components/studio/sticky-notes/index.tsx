import "server-only";
import { target } from "@/lib/sticky-notes/config";
import Board from "./board";

export default function StickyNotes() {
  // Static Studio. No database or request access when rendering the homepage.
  if (!target()) {
    if (process.env.STUDIO_NOTES_ENABLED === "1") throw Error("Invalid Studio Notes configuration");
    return null;
  }
  // Keep the static CTA hidden during the temporary ingress check. Still validate the build.
  if (process.env.STUDIO_NOTES_DIAGNOSTICS === "1") return null;
  return <Board />;
}
