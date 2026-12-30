import "server-only";
import { transportEvidence } from "./transport-probe";
import { preloadEvidence } from "./preload-probe";
import { isIP } from "node:net";
import { diagnosticsEnabled, target, type TargetFailure } from "./config";

type Failure = TargetFailure | "host_missing" | "path" | "query" | "fetch_site" | "local_host"
  | "host" | "forward_host_missing" | "forward_host" | "forward_proto_missing" | "forward_proto"
  | "url_protocol" | "url_origin" | "get_origin" | "peer_missing" | "peer_zone" | "peer_format"
  | "peer_forward" | "peer_real";

// Temporary server diagnostics. One fixed code per reason per warm instance.
// No request, environment values, errors or caller-supplied strings in logs.
const reported = new Set<Failure>();
let snapshots = 0;
function diagnose(reason: Failure) {
  if (diagnosticsEnabled() && snapshots < 2 &&
      ["vercel", "target_env", "git_ref", "git_owner", "git_repo", "tls", "pg", "openssl", "cert", "preload"].includes(reason)) {
    snapshots++;
    try { console.warn("[studio-transport]", transportEvidence()); } catch { /* Never affect the response. */ }
  }
  if (diagnosticsEnabled() && !reported.has(reason)) {
    reported.add(reason);
    try {
      console.warn("[studio-ingress]", reason);
      if (reason === "preload") console.warn("[studio-preload]", preloadEvidence());
    } catch { /* Never affect the response. */ }
  }
  return null;
}

export function ingress(request: Request) {
  const selected = target(process.env, diagnose);
  const h = request.headers;
  const host = h.get("host");
  const url = new URL(request.url);
  if (!selected) return null;
  if (!host) return diagnose("host_missing");
  if (url.pathname !== "/api/notes") return diagnose("path");
  if (request.method !== "GET" && url.search) return diagnose("query");
  if (h.has("sec-fetch-site") && !["none", "same-origin"].includes(h.get("sec-fetch-site")!))
    return diagnose("fetch_site");
  if (selected.kind === "local") {
    if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) return diagnose("local_host");
    return { target: selected, origin: "http://" + host, peer: "127.0.0.1" };
  }

  // Vercel direct ingress only. Do not interpret arbitrary forwarding chains.
  const publicHost = "www.farisazhar.com";
  const origin = "https://" + publicHost;
  // Next can reconstruct an internal URL behind the platform proxy.
  // Both external host headers must independently match the approved host.
  const internal = url.protocol === "https:" && url.hostname === "localhost";
  if (host !== publicHost) return diagnose("host");
  if (h.get("x-forwarded-host") !== publicHost)
    return diagnose(h.has("x-forwarded-host") ? "forward_host" : "forward_host_missing");
  if (h.get("x-forwarded-proto") !== "https")
    return diagnose(h.has("x-forwarded-proto") ? "forward_proto" : "forward_proto_missing");
  if (!internal && url.origin !== origin)
    return diagnose(url.protocol === "https:" ? "url_origin" : "url_protocol");
  if (request.method === "GET" && h.has("origin") && h.get("origin") !== origin)
    return diagnose("get_origin");
  const peer = h.get("x-vercel-forwarded-for");
  const failure = !peer ? "peer_missing" : peer.includes("%") ? "peer_zone" :
    isIP(peer) === 0 ? "peer_format" : peer !== h.get("x-forwarded-for") ? "peer_forward" :
    h.has("x-real-ip") && h.get("x-real-ip") !== peer ? "peer_real" : null;
  if (failure) diagnose(failure);
  return { target: selected, origin, peer: failure ? null : peer };
}
