import { findStudy, publicMediaPath } from "@/content/portfolio";
import { mediaType } from "@/lib/cases/manifest";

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
  // The fallback has no private reader, including for valid sessions and Range.
  return reject(403);
}

export { serve as GET, serve as HEAD };
