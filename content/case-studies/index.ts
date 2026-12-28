import "server-only";
import type { StudyEntry } from "@/content/portfolio";
import { configuredStorage, type Storage } from "@/lib/cases/storage";
import { parsePackage, type StudyPackage } from "@/lib/cases/manifest";

let provider: Storage | undefined;
export function storage() {
  return provider ??= configuredStorage();
}

// Only call after the publication and session checks. Cache the immutable
// package, never a response or an access decision. Retry a failed read.
const packages = new Map<string, Promise<StudyPackage | null>>();
export function getPackage(entry: StudyEntry) {
  let result = packages.get(entry.slug);
  if (!result) {
    result = Promise.resolve().then(async () =>
      parsePackage(await storage().manifest(entry), entry)
    ).catch(() => {
      packages.delete(entry.slug);
      console.error("Case package unavailable for", entry.directory);
      return null;
    });
    packages.set(entry.slug, result);
  }
  return result;
}
