import "server-only";
import { qaTarget } from "./qa-target";

export function onVercel() {
  const e = process.env;
  return e.VERCEL !== undefined || e.VERCEL_ENV !== undefined || e.VERCEL_TARGET_ENV !== undefined;
}

// Explicit opt-in for one reviewed Git revision on one protected preview.
// Production and all ordinary builds retain the Phase 2F local-only default.
function approvedPreview() {
  const e = process.env;
  if (e.NOTES_INGRESS !== "vercel-direct-preview" || e.VERCEL !== "1" ||
      e.VERCEL_ENV !== "preview" || e.VERCEL_TARGET_ENV !== "preview" ||
      e.NOTES_STORAGE_MODE !== "neon" || e.VERCEL_GIT_COMMIT_REF !== "preview/sticky-notes-qa" ||
      !/^[a-f0-9]{40}$/.test(e.NOTES_PREVIEW_SHA ?? "") || e.VERCEL_GIT_COMMIT_SHA !== e.NOTES_PREVIEW_SHA ||
      !/^[a-z0-9-]+\.vercel\.app$/.test(e.VERCEL_URL ?? "") ||
      !/^[a-f0-9]{64}$/.test(e.NOTES_SENDER_SECRET ?? "")) return false;
  try {
    const url = new URL(e.NOTES_DATABASE_URL ?? "");
    return url.hostname === qaTarget(e).pool && url.pathname === "/sticky_notes_qa" &&
      url.username === "sticky_notes_qa" && !!url.password;
  } catch { return false; }
}

export function notesMode() {
  if (onVercel()) return approvedPreview() ? "neon" : "local";
  const mode = process.env.NOTES_STORAGE_MODE;
  if (mode === "memory" || mode === "fixtures" || mode === "postgres-local" || mode === "neon") return mode;
  return !mode && process.env.NODE_ENV === "development" ? "fixtures" : "local";
}

export function sharedMode(mode = notesMode()) {
  return mode === "memory" || mode === "postgres-local" || mode === "neon" ? mode : null;
}
