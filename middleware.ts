import { NextRequest, NextResponse } from "next/server";
import { studyAt } from "@/content/portfolio";
import { isProduction, metaURL } from "@/content/seo";

// Restrict indexing to the canonical production host, including deployments
// reached via their generated alias. Authorization stays in the server reader.
export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const response = NextResponse.next();
  const protectedPage = studyAt(path)?.access.kind === "restricted";
  if (!isProduction || request.headers.get("host") !== new URL(metaURL).host ||
      protectedPage || path === "/archive" || path === "/lab") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = { matcher: ["/((?!_next/|case-art/|favicon.ico).*)"] };
