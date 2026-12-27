import "server-only";
import { cookies } from "next/headers";
import type { StudyEntry } from "@/content/portfolio";
import { credentials, validSession } from "./password";

export const cookieName = (entry: StudyEntry) => "__Host-case-" + entry.directory;

export async function canRead(entry: StudyEntry) {
  if (entry.status !== "published") return false;
  if (entry.access.kind === "public") return true;
  const secret = credentials(entry);
  if (!secret) return false;
  const token = (await cookies()).get(cookieName(entry))?.value;
  return !!token && validSession(entry.slug, token, secret);
}
