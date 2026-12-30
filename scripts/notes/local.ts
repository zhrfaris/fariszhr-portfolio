import { lstatSync, realpathSync } from "node:fs";
import { isAbsolute } from "node:path";
import postgres from "postgres";

export class Usage extends Error {}

// CLI-only. No remote URLs, implicit host fallback or privileged application login.
export function localDb(task: "moderate" | "backup" | "recover" | "migrate") {
  const restore = task === "recover" || (task === "migrate" && process.env.NOTES_OPERATOR_ENV === "local-restore");
  const host = process.env[restore ? "NOTES_RESTORE_SOCKET" : "NOTES_ADMIN_SOCKET"];
  if (process.env.VERCEL || process.env.VERCEL_ENV || !host || !isAbsolute(host) || /[,:]/.test(host)) {
    throw new Usage("A private local PostgreSQL socket directory is required.");
  }
  const dir = lstatSync(host);
  if (realpathSync(host) !== host || !dir.isDirectory() || dir.uid !== process.getuid?.() || (dir.mode & 0o077) !== 0) {
    throw new Usage("The socket directory must be owned by this user and private.");
  }
  const username = task === "migrate" ? "sticky_notes_migrator" : restore ? "sticky_notes_recovery" :
    task === "backup" ? "sticky_notes_backup" : "sticky_notes_moderator";
  return postgres({
    host, username, database: restore ? "sticky_notes_restore" : "sticky_notes_qa",
    port: 5432, max: 1, connect_timeout: 3, prepare: false, ssl: false,
    onnotice: () => {}, debug: false,
  });
}

export function fail(error: unknown) {
  // Do not log database exceptions, connection options, visitor input or keys.
  console.error(error instanceof Usage ? error.message : "Operation failed. Check local access and configuration.");
  process.exitCode = 1;
}
