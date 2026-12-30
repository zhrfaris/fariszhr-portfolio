import { checkLink } from "@/lib/sticky-notes/link";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {"Cache-Control":"private, no-store", "X-Robots-Tag":"noindex, nofollow"};
const hidden = () => new Response(null, {status:404, headers});

// Platform SSO is mandatory upstream. Set the probe SHA only after independently
// checking protection. No login, bypass token, SQL or database client here.
export function GET(request: Request) {
  const e = process.env;
  const host = e.VERCEL_URL ?? "";
  const sha = e.VERCEL_GIT_COMMIT_SHA ?? "";
  const h = request.headers, u = new URL(request.url);
  if (e.VERCEL !== "1" || e.VERCEL_ENV !== "preview" || e.VERCEL_TARGET_ENV !== "preview" ||
      e.VERCEL_GIT_COMMIT_REF !== "preview/studio-native" ||
      e.VERCEL_GIT_REPO_OWNER !== "zhrfaris" || e.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio" ||
      !/^[0-9a-f]{40}$/.test(sha) || e.STUDIO_LINK_PROBE_SHA !== sha ||
      !/^fariszhr-portfolio-[a-z0-9]{9}-faris-azhar-s-projects\.vercel\.app$/.test(host) ||
      e.STUDIO_NOTES_ENABLED === "1" || "STUDIO_NOTES_PASSWORD" in e || "STUDIO_NOTES_SENDER_SECRET" in e ||
      request.method !== "GET" || u.pathname !== "/api/studio-link" || u.search ||
      u.protocol !== "https:" || (u.host !== host && u.hostname !== "localhost") ||
      h.get("host") !== host || h.get("x-forwarded-host") !== host ||
      h.get("x-forwarded-proto") !== "https" ||
      (h.has("origin") && h.get("origin") !== "https://" + host)) return hidden();
  try {
    return Response.json(checkLink(), {headers});
  } catch {
    return new Response(null, {status:503, headers});
  }
}

export const HEAD = hidden;
export const POST = hidden;
export const PUT = hidden;
export const PATCH = hidden;
export const DELETE = hidden;
export const OPTIONS = hidden;
