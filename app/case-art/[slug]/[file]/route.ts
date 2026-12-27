import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { auth } from "@/auth";
import { getCaseStudy } from "@/content/case-studies";
import { db } from "@/lib/db";
import { hasUnlockedPost } from "@/lib/post-lock";

export const dynamic = "force-dynamic";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; file: string }> },
) {
  const { slug, file } = await params;
  const study = getCaseStudy(slug);
  const missing = () => new Response(null, { status: 404, headers });
  if (!study || !/^[a-z0-9-]+\.(webp|svg)$/.test(file)) return missing();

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
  if (new URL(request.url).searchParams.get("editor") === "1") {
    const session = await auth();
    if (!session?.user.id || session.user.id !== post.authorId)
      return missing();
  } else {
    if (post.status !== "ACTIVE") return missing();
    if (post.isRestricted && !(await hasUnlockedPost(slug, post)))
      return new Response(null, { status: 403, headers });
  }

  try {
    const bytes = await readFile(
      join(process.cwd(), "content/case-studies", study.directory, file),
    );
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type": file.endsWith(".svg") ? "image/svg+xml" : "image/webp",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing();
    throw error;
  }
}
