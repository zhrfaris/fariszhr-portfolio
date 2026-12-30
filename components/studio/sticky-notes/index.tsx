import { notesMode, sharedMode } from "@/lib/sticky-notes/mode";
import Board from "./board";

export default async function StickyNotes() {
  const mode = notesMode();
  if (mode === "disabled") return null;
  const samples = mode === "fixtures" ? (await import("./samples")).samples : [];
  return <Board samples={samples} shared={sharedMode(mode) !== null} />;
}
