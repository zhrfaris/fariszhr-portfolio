import "server-only";
import { operatorOnly } from "@/scripts/archive-preview/one/policy";
import { integrated } from "@/scripts/archive-preview/target";

export function onVercel() {
  const e = process.env;
  return e.VERCEL !== undefined || e.VERCEL_ENV !== undefined || e.VERCEL_TARGET_ENV !== undefined;
}

export function notesMode() {
  if (operatorOnly()) return "disabled";
  if (onVercel() || process.env.ORIGIN_QA_MODE !== undefined || process.env.ARCHIVE_PRIVATE_QA === "hosted") return integrated() ? "sandbox" : "local";
  const mode = process.env.NOTES_STORAGE_MODE;
  if (mode === "memory" || mode === "fixtures" || mode === "postgres-local" || mode === "neon") return mode;
  return !mode && process.env.NODE_ENV === "development" ? "fixtures" : "local";
}

export function sharedMode(mode = notesMode()) {
  if (operatorOnly()) return null;
  return mode === "sandbox" || mode === "memory" || mode === "postgres-local" || mode === "neon" ? mode : null;
}
