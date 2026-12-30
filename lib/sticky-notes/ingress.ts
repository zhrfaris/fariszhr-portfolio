import "server-only";
import { isIP } from "node:net";
import { target } from "./config";

export function ingress(request: Request) {
  const selected = target();
  const h = request.headers;
  const host = h.get("host");
  const url = new URL(request.url);
  if (!selected || !host || url.pathname !== "/api/notes" ||
      (request.method !== "GET" && url.search) ||
      (h.has("sec-fetch-site") && !["none", "same-origin"].includes(h.get("sec-fetch-site")!))) return null;
  if (selected.kind === "local") {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return null;
    return { target: selected, origin: "http://" + host, peer: "127.0.0.1" };
  }

  // Vercel direct ingress only. Do not interpret arbitrary forwarding chains.
  const publicHost = "www.farisazhar.com";
  const origin = "https://" + publicHost;
  // Next can reconstruct an internal URL behind the platform proxy.
  // Both external host headers must independently match the approved host.
  const internal = url.protocol === "https:" && url.hostname === "localhost";
  if (host !== publicHost || h.get("x-forwarded-host") !== publicHost ||
      h.get("x-forwarded-proto") !== "https" || (!internal && url.origin !== origin) ||
      (request.method === "GET" && h.has("origin") && h.get("origin") !== origin)) return null;
  const peer = h.get("x-vercel-forwarded-for");
  const valid = peer && !peer.includes("%") && isIP(peer) !== 0 &&
    peer === h.get("x-forwarded-for") && (!h.has("x-real-ip") || h.get("x-real-ip") === peer);
  return { target: selected, origin, peer: valid ? peer : null };
}
