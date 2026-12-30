import { review } from "./scripts/archive-preview/one/review";
import { NextRequest, NextResponse } from "next/server";
import { publicStudies, studyAt } from "@/content/portfolio";
import { isProduction, metaURL } from "@/content/seo";

// Restrict indexing to the canonical production host, including deployments
// reached via their generated alias. Authorization stays in the server reader.
export async function middleware(request: NextRequest) {
  const gated = await review(request);
  if (gated) return gated;
  const path = request.nextUrl.pathname;
  if (path.startsWith("/case-media/")) {
    const directory = path.split("/")[2];
    if (!publicStudies.some((entry) => entry.directory === directory))
      return new NextResponse(null, { status: 404 });
  }
  const response = NextResponse.next();
  const protectedPage = studyAt(path)?.access.kind === "restricted";
  if (!isProduction || request.headers.get("host") !== new URL(metaURL).host ||
      protectedPage || path === "/archive" || path === "/lab") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = { matcher: ["/((?!_next/|case-art/|favicon.ico).*)"] };
