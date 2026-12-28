import { findStudy, publicMediaPath } from "@/content/portfolio";
import { getPackage, storage } from "@/content/case-studies";
import { canRead } from "@/lib/cases/access";
import { mediaType } from "@/lib/cases/manifest";
import { parseRange } from "@/lib/cases/range";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string; path: string[] }> };

async function serve(request: Request, { params }: Context) {
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "X-Robots-Tag": "noindex",
    Vary: "Cookie",
  });
  const reject = (status: number) => new Response(null, { headers, status });
  const { slug, path } = await params;
  const file = path[0];
  const type = mediaType(file);
  const entry = findStudy(slug);
  if (!entry || path.length !== 1 || !type || new URL(request.url).searchParams.has("editor"))
    return reject(404);
  // Preserve direct bookmarks to assets from the protected release.
  if (entry.access.kind === "public") {
    headers.set("Location", publicMediaPath(entry.directory) + "/" + file);
    return new Response(null, { status: 307, headers });
  }
  if (!(await canRead(entry))) return reject(403);
  const data = await getPackage(entry);
  if (!data || !Object.hasOwn(data.files, file)) return reject(404);

  try {
    const media = await storage().media(entry.directory, file, data.files[file]);
    const video = type === "video/mp4";
    if (video) headers.set("Accept-Ranges", "bytes");
    const requested = video && request.method === "GET" && request.headers.get("range");
    const range = requested ? parseRange(requested, media.size) : undefined;
    if (range === null) {
      headers.set("Content-Range", "bytes */" + media.size);
      return reject(416);
    }
    if (range) headers.set("Content-Range", `bytes ${range.start}-${range.end}/${media.size}`);
    const length = range ? range.end - range.start + 1 : media.size;
    const body = request.method === "HEAD" ? null : await media.stream(range);
    headers.set("Content-Length", String(length));
    headers.set("Content-Type", type);
    return new Response(body, { status: range ? 206 : 200, headers });
  } catch {
    return reject(404);
  }
}

export { serve as GET, serve as HEAD };
