import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { photoNumber, photography } from "../../lib/archive/photography";
import { localPreview, unavailable } from "./guard";

export async function download(request: Request, id: string) {
  const root = process.env.ARCHIVE_DERIVATIVES;
  const url = new URL(request.url);
  if (!root || !localPreview(request) || !photoNumber(id) || url.search ||
      url.pathname !== "/archive-preview/download/" + id) return unavailable();
  try {
    const output = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
    const files = photography(output, name => "/review-media/" + name);
    return await files.download(id, name => readFile(join(root, name)));
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
