// TEMPORARY: protected staged production only. Never promote this revision.
// Pin STUDIO_GATE_DIAGNOSTIC_SHA only after checking Vercel protection and
// disabling auto-assignment. A hostname by itself is not proof of protection.
import type { RedisFailure } from "./redis-limit";

export type GateFailure = RedisFailure | "request" | "credentials" | "headers" |
  "storage_mode" | "limiter" | "verification" | "session";

const last = new Map<GateFailure, number>();
type RequestHeaders = Pick<Headers, "get">;

function protectedStage(h: RequestHeaders, env: NodeJS.ProcessEnv) {
  const url = env.VERCEL_URL;
  const sha = env.STUDIO_GATE_DIAGNOSTIC_SHA;
  const forwarded = h.get("x-forwarded-host");
  return env.VERCEL === "1" && env.VERCEL_ENV === "production" &&
    env.VERCEL_TARGET_ENV === "production" && env.VERCEL_GIT_COMMIT_REF === "main" &&
    env.VERCEL_GIT_REPO_OWNER === "zhrfaris" && env.VERCEL_GIT_REPO_SLUG === "fariszhr-portfolio" &&
    !!sha && /^[a-f0-9]{40}$/.test(sha) && sha === env.VERCEL_GIT_COMMIT_SHA &&
    sha === env.STUDIO_APPROVED_SOURCE_SHA && !!url &&
    /^fariszhr-portfolio-[a-z0-9]{9}-faris-azhar-s-projects\.vercel\.app$/.test(url) &&
    url !== env.VERCEL_BRANCH_URL && url !== env.VERCEL_PROJECT_PRODUCTION_URL &&
    h.get("host") === url && (forwarded === null || forwarded === url) &&
    h.get("origin") === "https://" + url && h.get("x-forwarded-proto") === "https";
}

export function gateFailure(reason: GateFailure, h?: RequestHeaders) {
  // Only constant categories. No exception, request, provider data or identifiers.
  const now = Date.now();
  if (now - (last.get(reason) ?? 0) >= 60_000) {
    last.set(reason, now);
    console.warn("[case-gate]", reason);
  }
  const unavailable = { success: false, error: "unavailable" } as const;
  return h && protectedStage(h, process.env) ? { ...unavailable, diagnostic: reason } : unavailable;
}
