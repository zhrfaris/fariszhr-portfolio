// Server configuration only. Both static rendering and the API use this gate.
// No fallback to a shared project URL or to browser storage.
type Env = Readonly<Record<string, string | undefined>>;
export type Target =
  | { kind: "local"; socket: string }
  | { kind: "production"; host: string; endpoint: string; branch: string; password: string };

export function target(env: Env = process.env): Target | null {
  if (env.STUDIO_NOTES_ENABLED !== "1" ||
      !/^[a-f0-9]{64}$/.test(env.STUDIO_NOTES_SENDER_SECRET ?? "")) return null;
  const socket = env.STUDIO_NOTES_SOCKET;
  if (!env.VERCEL && !env.VERCEL_ENV && !env.VERCEL_TARGET_ENV && !env.VERCEL_URL &&
      socket && /^\/tmp\/studio-notes-[a-zA-Z0-9]+$/.test(socket) && !env.STUDIO_NOTES_PASSWORD) {
    return { kind: "local", socket };
  }
  const host = env.STUDIO_NOTES_POOL_HOST ?? "";
  const endpoint = env.STUDIO_NOTES_ENDPOINT ?? "";
  const branch = env.STUDIO_NOTES_BRANCH ?? "";
  const password = env.STUDIO_NOTES_PASSWORD ?? "";
  if (socket || env.VERCEL !== "1" || env.VERCEL_ENV !== "production" ||
      env.VERCEL_TARGET_ENV !== "production" || env.VERCEL_GIT_COMMIT_REF !== "main" ||
      env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" || env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio" ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === "0" || env.PGOPTIONS || env.PGSSLMODE ||
      !/^br-[a-z0-9-]{5,64}$/.test(branch) || !/^ep-[a-z0-9-]{5,64}$/.test(endpoint) ||
      !/^ep-[a-z0-9-]+-pooler\.(?:c-\d+\.)?ap-southeast-1\.aws\.neon\.tech$/.test(host) ||
      !host.startsWith(endpoint + "-pooler.") || !/^[\w-]{16,128}$/.test(password) ||
      password === env.STUDIO_NOTES_SENDER_SECRET) return null;
  return { kind: "production", host, endpoint, branch, password };
}
