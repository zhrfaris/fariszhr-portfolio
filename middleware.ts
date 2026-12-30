import { live, reader } from "@/lib/archive/release/policy";
import { NextRequest, NextResponse } from "next/server";
import { publicStudies, studyAt } from "@/content/portfolio";
import { isProduction, metaURL } from "@/content/seo";

// Restrict indexing to the canonical production host, including deployments
// reached via their generated alias. Authorization stays in the server reader.
export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/case-media/")) {
    const directory = path.split("/")[2];
    if (!publicStudies.some((entry) => entry.directory === directory))
      return new NextResponse(null, { status: 404 });
  }
  const response = NextResponse.next();
  if (path === "/archive/recipient" || path === "/archive/recipient/") {
    if (path.endsWith("/") || request.nextUrl.search || !live(request.headers) || !reader(process.env)) {
      return new NextResponse(null,{status:404,headers:{"Cache-Control":"private, no-store"}});
    }
    response.headers.set("Referrer-Policy","no-referrer");
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
    response.headers.set("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://res.cloudinary.com; font-src 'self' https://res.cloudinary.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
  }
  const protectedPage = studyAt(path)?.access.kind === "restricted";
  if (!isProduction || request.headers.get("host") !== new URL(metaURL).host ||
      protectedPage || path === "/archive" || path === "/lab") {
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  return response;
}

export const config = { matcher: ["/((?!_next/|case-art/|favicon.ico).*)"] };
