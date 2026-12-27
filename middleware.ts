import { NextRequest, NextResponse } from "next/server";
import { findStudy } from "@/content/portfolio";

// A streaming loading boundary can already have sent a 200 before notFound().
// Reject missing and unpublished slugs before starting the article response.
// Actual content authorization is enforced in the page and media route.
export function middleware(request: NextRequest) {
  const slug = request.nextUrl.pathname.split("/")[2];
  if (!findStudy(slug)) {
    return NextResponse.rewrite(new URL("/404", request.url), {
      status: 404,
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  return NextResponse.next();
}

export const config = { matcher: "/portfolios/:slug" };
