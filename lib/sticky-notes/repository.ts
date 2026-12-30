import type { Area } from "@/components/studio/sticky-notes/viewport";
import { limit, type Note, type PlacedNote } from "@/components/studio/sticky-notes/model";

export type Sender = { tag: string; network: [string, string]; fingerprint: (message: string) => string };
export type Status = "visible" | "hidden" | "deleted";
export type Submission = { note: PlacedNote; created: boolean };
export interface NoteRepository {
  visible(area?: Area): Promise<PlacedNote[]>;
  attach(requestId: string, input: unknown, sender: Sender): Promise<Submission>;
  // Operator-only. No moderation route is exposed to visitors.
  moderate(id: string, status: Status): Promise<boolean>;
}

export class NoteError extends Error {
  constructor(readonly code: "invalid" | "conflict" | "unavailable") {
    super(code);
  }
}

export class SubmissionLimit extends Error {
  constructor(readonly retryAfter: number, readonly duplicate: boolean) {
    super("Please retry later");
  }
}

// Do not coerce or truncate wire data. Limit bytes as well as graphemes so
// a single character with thousands of combining marks cannot exhaust the server.
export function submission(requestId: string, input: unknown): Note {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(requestId) ||
      !input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).some(k => k !== "message" && k !== "name")) throw new NoteError("invalid");
  const { message, name = "" } = input as Partial<Note>;
  if (typeof message !== "string" || typeof name !== "string" ||
      Buffer.byteLength(message) > 8192 || Buffer.byteLength(name) > 2048 ||
      /[\p{Cs}]/u.test(message) || /[\p{Cs}]/u.test(name) ||
      /\p{Cc}/u.test((message + name).replace(/[\r\n\t]/g, ""))) throw new NoteError("invalid");
  const body = message.replace(/\r\n?/g, "\n");
  if (!body.replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim() || body !== limit(body, "message") || name !== limit(name, "name")) {
    throw new NoteError("invalid");
  }
  return { message: body, name: name.trim() };
}

export function replay(existing: PlacedNote, status: Status, input: Note): Submission {
  if (status !== "visible") throw new NoteError("unavailable");
  if (existing.message !== input.message || existing.name !== input.name) throw new NoteError("conflict");
  return { note: existing, created: false };
}
