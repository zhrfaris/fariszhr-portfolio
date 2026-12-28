import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { StudyEntry } from "../../content/portfolio";
import { articleSchema } from "./manifest";

// Only sanitized publication copies live in this directory. No private
// package path, storage credentials or sessions are needed to render them.
export async function readArticle(entry: StudyEntry) {
  if (entry.access.kind !== "public" || entry.status !== "published" ||
      !/^[a-z0-9-]+$/.test(entry.directory)) throw Error("Unpublished case");
  const file = join(process.cwd(), "content/articles", entry.directory + ".json");
  const data = articleSchema.parse(JSON.parse(await readFile(file, "utf8")));
  if (data.directory !== entry.directory || data.slug !== entry.slug)
    throw Error("Article identity mismatch");
  return data;
}
