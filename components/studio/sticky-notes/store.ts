import type { Area } from "./viewport";
import { limit, type Note, type PlacedNote } from "./model";

// Keep only visitor input here. Figma samples are never copied into storage.
const storageKey = (fixtures: boolean) => fixtures ? "studio.sticky-notes.v1" : "studio.sticky-notes.local.v2";

function valid(note: unknown): note is Note {
  if (!note || typeof note !== "object") return false;
  const { name, message } = note as Note;
  return typeof name === "string" && typeof message === "string" &&
    !!message.trim() && limit(name, "name") === name && limit(message, "message") === message;
}

export function readNotes(fixtures: boolean): Note[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(storageKey(fixtures)) ?? "[]");
    return Array.isArray(data) ? data.filter(valid).map(({ name, message }) => ({ name, message })) : [];
  } catch {
    return [];
  }
}

export function saveNotes(notes: Note[], fixtures: boolean) {
  try {
    localStorage.setItem(storageKey(fixtures), JSON.stringify(notes));
  } catch {
    // If storage is unavailable the current Studio session still owns the notes.
  }
}

export async function fetchNotes(area: Area, signal: AbortSignal): Promise<PlacedNote[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(area)) params.set(key, String(value));

  // A single retry for transient read failures. Never resubmit a visitor's
  // message in the background. The editor keeps its original idempotency key.
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.throwIfAborted();
    signal.addEventListener("abort", abort, { once: true });
    const timeout = window.setTimeout(abort, 8000);
    try {
      const response = await fetch("/api/notes?" + params, { signal: controller.signal, cache: "no-store" });
      if (response.ok) return await response.json();
      if (response.status < 500) throw Error("Invalid notes request");
    } catch (error) {
      if (signal.aborted || attempt || !(error instanceof TypeError || controller.signal.aborted)) throw error;
    } finally {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
    }
    if (attempt) throw Error("Notes unavailable");
    await new Promise(resolve => window.setTimeout(resolve, 300));
  }
}

export class SendLimit extends Error {
  constructor(readonly until: number, readonly duplicate: boolean) {
    super("Please retry later");
  }
}

export async function postNote(key: string, payload: string, signal: AbortSignal): Promise<PlacedNote> {
  // Only senders need the short-lived HttpOnly cookie. A HEAD does not
  // load the Hall or touch PostgreSQL. The same cookie works across tabs.
  const session = await fetch("/api/notes", {
    method: "HEAD", signal, cache: "no-store", headers: { "X-Notes-Session": "1" },
  });
  if (!session.ok) throw Error("Notes unavailable");
  const response = await fetch("/api/notes", {
    method: "POST", signal, body: payload,
    headers: { "Content-Type": "application/json", "Idempotency-Key": key },
  });
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After"));
    const { reason } = await response.json();
    if (Number.isInteger(seconds) && seconds > 0 && seconds <= 3600) {
      throw new SendLimit(Date.now() + seconds * 1000, reason === "duplicate");
    }
  }
  if (!response.ok) throw Error("Note not saved");
  return response.json();
}
