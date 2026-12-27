import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { auth } from "@/auth";
import { caseAsset } from "@/content/case-studies";
import { db } from "@/lib/db";
import { hasUnlockedPost } from "@/lib/post-lock";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'none'; sandbox",
};
const types: Record<string, string> = {
  webp: "image/webp",
  svg: "image/svg+xml",
  png: "image/png",
  js: "text/javascript",
  css: "text/css",
  woff: "font/woff",
  mp4: "video/mp4",
};

function video(bytes: Uint8Array<ArrayBuffer>, range: string | null) {
  const size = bytes.length;
  const videoHeaders = {
    ...headers,
    "Content-Type": types.mp4,
    "Accept-Ranges": "bytes",
  };
  if (!range) return new Response(bytes, { headers: videoHeaders });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match?.[2]));
  const end =
    match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!match || start > end || start >= size)
    return new Response(null, {
      status: 416,
      headers: { ...videoHeaders, "Content-Range": "bytes */" + size },
    });
  return new Response(bytes.subarray(start, end + 1), {
    status: 206,
    headers: {
      ...videoHeaders,
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1),
    },
  });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> },
) {
  const { slug, path } = await params;
  const missing = () => new Response(null, { status: 404, headers });
  // Relative imports in the player, including fonts, must remain author-only
  // in a draft. Preserve the previous query form for standalone images.
  const editor = path.length === 2 && path[0] === "editor";
  if (!editor && path.length !== 1) return missing();
  const file = path[path.length - 1];
  if (!/^[\w-]+\.[a-z0-9]+$/.test(file)) return missing();
  const type = types[file.split(".")[1]];
  const asset = caseAsset(slug, file);
  if (!asset || !type) return missing();

  const post = await db.post.findUnique({
    where: { slug },
    select: {
      id: true,
      authorId: true,
      status: true,
      isRestricted: true,
      passwordHashed: true,
    },
  });
  if (!post) return missing();
  if (editor || new URL(request.url).searchParams.get("editor") === "1") {
    const session = await auth();
    if (!session?.user.id || session.user.id !== post.authorId)
      return missing();
  } else {
    if (post.status !== "ACTIVE") return missing();
    if (post.isRestricted && !(await hasUnlockedPost(slug, post)))
      return new Response(null, { status: 403, headers });
  }
  try {
    const bytes = await readFile(asset.path);
    if (
      asset.digest !== null &&
      createHash("sha256").update(bytes).digest("hex") !== asset.digest
    )
      return missing();
    const body = new Uint8Array(bytes);
    if (type === types.mp4) return video(body, request.headers.get("range"));
    return new Response(body, {
      headers: { ...headers, "Content-Type": type },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
    throw error;
  }
}
