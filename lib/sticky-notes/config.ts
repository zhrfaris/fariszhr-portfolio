// Server configuration only. Both static rendering and the API use this gate.
// No fallback to a shared project URL or to browser storage.
type Env = Readonly<Record<string, string | undefined>>;
export type Target =
  | { kind: "local"; socket: string }
  | { kind: "production"; host: string; endpoint: string; branch: string; password: string };

export const endpointId = "ep-fancy-salad-bsjzb9pb";
export const studioHost = endpointId + ".c-7.ap-southeast-1.aws.neon.tech";
export const studioBranch = "br-green-fog-bs47zre9";

export function unsafeTransport(env: Env) {
  return env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
    Object.keys(env).some(key => /^(PG[A-Z_]|OPENSSL_|SSL_CERT_|LD_PRELOAD)/.test(key) && env[key]);
}

export function target(env: Env = process.env): Target | null {
  if (env.STUDIO_NOTES_ENABLED !== "1" ||
      !/^[a-f0-9]{64}$/.test(env.STUDIO_NOTES_SENDER_SECRET ?? "")) return null;
  const socket = env.STUDIO_NOTES_SOCKET;
  if (!env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV && !env.VERCEL_URL &&
      socket && /^\/tmp\/studio-notes-[a-zA-Z0-9]+$/.test(socket) && !env.STUDIO_NOTES_PASSWORD) {
    return { kind: "local", socket };
  }
  const host = env.STUDIO_NOTES_DIRECT_HOST ?? "";
  const endpoint = env.STUDIO_NOTES_ENDPOINT ?? "";
  const branch = env.STUDIO_NOTES_BRANCH ?? "";
  const password = env.STUDIO_NOTES_PASSWORD ?? "";
  if (socket || env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
      env.VERCEL_TARGET_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF !== "main" ||
      env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" || env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio" ||
      env.STUDIO_NOTES_POOL_HOST || unsafeTransport(env) ||
      Object.keys(env).some(key => /^STUDIO_(MODERATOR|BACKUP|OWNER|MAINTENANCE)_/.test(key)) ||
      branch !== studioBranch || host !== studioHost || endpoint !== endpointId ||
      !/^[a-zA-Z0-9_-]{16,128}$/.test(password) ||
      password === env.STUDIO_NOTES_SENDER_SECRET) return null;
  return { kind: "production", host, endpoint, branch, password };
}
