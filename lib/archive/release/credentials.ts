export type Role = "archive_api" | "archive_worker";
export function credentials(role:Role, env:Record<string,string|undefined>) {
  try {
    const u = new URL(env.ARCHIVE_DATABASE_URL || "");
    if (u.protocol !== "postgresql:" || !u.password || u.username !== role ||
      u.hostname.includes("-pooler.") || u.hostname !== env.ARCHIVE_DATABASE_HOST || !/^[a-z0-9.-]+$/.test(u.hostname) ||
      u.pathname !== "/neondb" || u.hash || u.search !== "?sslmode=verify-full" ||
      (u.port && u.port !== "5432")) throw Error();
    if (/[\x00-\x1f\x7f]/.test(decodeURIComponent(u.password))) throw Error();
    return u;
  } catch { throw Error("Archive database unavailable"); }
}
