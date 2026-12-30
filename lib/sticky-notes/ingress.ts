import "server-only";
import { allowed } from "@/scripts/archive-preview/control";
import { isIP } from "node:net";
import { onVercel, sharedMode } from "./mode";

// Only the platform's direct deployment URL is supported. No aliases or
// extra proxies. Vercel overwrites X-Forwarded-For on this ingress.
// https://vercel.com/docs/headers/request-headers
export function ingress(request: Request) {
  if ((onVercel() || process.env.ARCHIVE_PRIVATE_QA === "hosted") && !allowed(request.headers)) return null;
  const mode = sharedMode();
  const host = request.headers.get("host");
  if (!mode || !host) return null;
  if (!onVercel()) {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return null;
    return { mode, origin: "http://" + host, peer: "127.0.0.1" } as const;
  }

  const h = request.headers;
  // Next may reconstruct a loopback origin behind its trusted proxy. Only
  // accept that form with both deployment headers and a verified session.
  const url=new URL(request.url);
  const internal=url.protocol==="https:" && url.hostname==="localhost" && h.get("x-forwarded-host")===host;
  if (url.pathname!=="/api/notes" || host !== process.env.VERCEL_URL ||
      (!internal && url.origin !== "https://" + host) ||
      h.get("x-forwarded-proto") !== "https" ||
      (h.has("x-forwarded-host") && h.get("x-forwarded-host") !== host)) return null;
  // Ignore RFC 7239 Forwarded. Only the matching Vercel peer headers count.
  const peer = h.get("x-vercel-forwarded-for");
  const valid = peer && !peer.includes("%") && isIP(peer) !== 0 &&
    peer === h.get("x-forwarded-for") && (!h.has("x-real-ip") || h.get("x-real-ip") === peer);
  // No IP list parsing, client-selected header precedence or loopback fallback.
  return { mode, origin: "https://" + host, peer: valid ? peer : null } as const;
}
