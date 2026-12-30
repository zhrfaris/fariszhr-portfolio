// Server configuration only. Both static rendering and the API use this gate.
// No fallback to a shared project URL or to browser storage.
import { runtimeConfigSafe } from "./transport-probe";
import { runtimePreloadSafe } from "./preload-probe";

type Env = Readonly<Record<string, string | undefined>>;
export type Target =
  | { kind: "local"; socket: string }
  | { kind: "production"; host: string; endpoint: string; branch: string; password: string };

export const endpointId = "ep-fancy-salad-bsjzb9pb";
export const studioHost = endpointId + ".c-7.ap-southeast-1.aws.neon.tech";
export const studioBranch = "br-green-fog-bs47zre9";

export function diagnosticsEnabled() {
  return process.env.VERCEL_ENV === "production" && process.env.STUDIO_NOTES_ENABLED === "1" &&
    process.env.STUDIO_NOTES_DIAGNOSTICS === "1";
}

export type TargetFailure = "disabled" | "sender" | "socket" | "vercel" | "environment"
  | "target_env" | "git_ref" | "git_owner" | "git_repo" | "pool" | "tls" | "pg" | "openssl"
  | "cert" | "preload" | "privileged" | "branch" | "direct_host" | "endpoint" | "password" | "reuse";

function transportFailure(env: Env): TargetFailure | null {
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0") return "tls";
  for (const key of Object.keys(env)) {
    if (key.startsWith("LD_PRELOAD") && key !== "LD_PRELOAD") return "preload";
    if (/^PG[A-Z_]/.test(key) && env[key]) return "pg";
    if (key.startsWith("OPENSSL_") && key !== "OPENSSL_CONF" && env[key]) return "openssl";
    if (key.startsWith("SSL_CERT_") && env[key]) return "cert";
  }
  if (!runtimeConfigSafe(env)) return "openssl";
  return runtimePreloadSafe(env) ? null : "preload";
}

export function unsafeTransport(env: Env) {
  return transportFailure(env) !== null;
}

export function target(env: Env = process.env, report?: (reason: TargetFailure) => void): Target | null {
  function reject(reason: TargetFailure) {
    report?.(reason);
    return null;
  }
  if (env.STUDIO_NOTES_ENABLED !== "1") return reject("disabled");
  // A stale or malformed proof setting must never enable public writes or cleanup.
  const proof = env.STUDIO_NOTES_READ_PROOF;
  if (proof !== undefined && (env.VERCEL_ENV !== "production" || env.STUDIO_NOTES_DIAGNOSTICS !== "1" ||
      (proof !== "runtime" && proof !== "expiry") || (env.STUDIO_EXPIRY_ENABLED ?? "0") !== "0"))
    return reject("disabled");
  if (!/^[a-f0-9]{64}$/.test(env.STUDIO_NOTES_SENDER_SECRET ?? "")) return reject("sender");
  const socket = env.STUDIO_NOTES_SOCKET;
  if (!env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV && !env.VERCEL_URL &&
      socket && /^\/tmp\/studio-notes-[a-zA-Z0-9]+$/.test(socket) && !env.STUDIO_NOTES_PASSWORD) {
    const failure = transportFailure(env);
    if (failure) return reject(failure);
    return { kind: "local", socket };
  }
  const host = env.STUDIO_NOTES_DIRECT_HOST ?? "";
  const endpoint = env.STUDIO_NOTES_ENDPOINT ?? "";
  const branch = env.STUDIO_NOTES_BRANCH ?? "";
  const password = env.STUDIO_NOTES_PASSWORD ?? "";
  if (socket) return reject("socket");
  if (env.VERCEL !== "1") return reject("vercel");
  if (env.VERCEL_ENV !== "production") return reject("environment");
  if (env.VERCEL_TARGET_ENV !== "production") return reject("target_env");
  if (env.VERCEL_GIT_COMMIT_REF !== "main") return reject("git_ref");
  if (env.VERCEL_GIT_REPO_OWNER !== "zhrfaris") return reject("git_owner");
  if (env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio") return reject("git_repo");
  if (env.STUDIO_NOTES_POOL_HOST) return reject("pool");
  const transport = transportFailure(env);
  if (transport) return reject(transport);
  if (Object.keys(env).some(key => /^STUDIO_(MODERATOR|BACKUP|OWNER|MAINTENANCE)_/.test(key)))
    return reject("privileged");
  if (branch !== studioBranch) return reject("branch");
  if (host !== studioHost) return reject("direct_host");
  if (endpoint !== endpointId) return reject("endpoint");
  if (!/^[a-zA-Z0-9_-]{16,128}$/.test(password)) return reject("password");
  if (password === env.STUDIO_NOTES_SENDER_SECRET) return reject("reuse");
  return { kind: "production", host, endpoint, branch, password };
}
