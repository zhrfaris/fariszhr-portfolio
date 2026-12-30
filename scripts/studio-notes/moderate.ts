// Private CLI only. The moderator login is never a web environment variable.
import { parseArgs } from "node:util";
import { lstatSync } from "node:fs";
import postgres, { type TransactionSql } from "postgres";

class Usage extends Error {}

async function moderate(run: (db: TransactionSql) => Promise<void>) {
  const e = process.env;
  if (e.VERCEL || e.VERCEL_ENV || e.NODE_TLS_REJECT_UNAUTHORIZED === "0" || e.PGOPTIONS || e.PGSSLMODE)
    throw Error("Not an operator environment");
  const socket = e.STUDIO_NOTES_SOCKET;
  const host = e.STUDIO_MODERATOR_HOST ?? "";
  const endpoint = e.STUDIO_NOTES_ENDPOINT ?? "";
  const branch = e.STUDIO_NOTES_BRANCH ?? "";
  const password = e.STUDIO_MODERATOR_PASSWORD;
  if (socket) {
    const dir = lstatSync(socket);
    if (!/^\/tmp\/studio-notes-[a-zA-Z0-9]+$/.test(socket) || password || host || endpoint || branch ||
        !dir.isDirectory() || dir.uid !== process.getuid?.() || (dir.mode & 0o077)) throw Error();
  } else if (!/^br-[a-z0-9-]{5,64}$/.test(branch) || !/^ep-[a-z0-9-]{5,64}$/.test(endpoint) ||
      !host.startsWith(endpoint + ".") || !/^ep-[a-z0-9-]+\.(?:c-\d+\.)?ap-southeast-1\.aws\.neon\.tech$/.test(host) ||
      !password || e.STUDIO_NOTES_PASSWORD) throw Error();
  const client = postgres({
    username: "studio_notes_moderator", database: "studio_notes", port: 5432,
    host: socket ?? host, password, max: 1, connect_timeout: 5, prepare: false, fetch_types: false,
    ssl: socket ? false : { rejectUnauthorized: true, minVersion: "TLSv1.2", servername: host },
    onnotice: () => {},
  });
  try {
    await client.begin(async db => {
      await db`SET LOCAL statement_timeout = 5000`;
      await db`SET LOCAL search_path = pg_catalog, pg_temp`;
      const where = socket
        ? db`inet_server_addr() IS NULL AND current_setting('cluster_name') = 'studio_local'`
        : db`current_setting('neon.branch_id',true) = ${branch} AND current_setting('neon.endpoint_id',true) = ${endpoint}`;
      const [row] = await db`SELECT (${where}) AND current_database()='studio_notes'
        AND session_user=current_user AND current_user='studio_notes_moderator'
        AND NOT has_any_column_privilege('sticky_notes.notes','UPDATE,INSERT')
        AND NOT has_table_privilege('sticky_notes.notes','DELETE,TRUNCATE')
        AND NOT has_function_privilege('sticky_notes.lock_hall()','EXECUTE') AS ok`;
      if (row?.ok !== true) throw Error();
      await run(db);
    });
  } finally {
    await client.end();
  }
}

const usage = new Usage(
  "Use latest [--limit N], search [--text VALUE] [--name VALUE] [--from YYYY-MM-DD] [--to YYYY-MM-DD], " +
  "hide ID, restore ID, delete ID --confirm ID or expire."
);

function date(value: string | undefined) {
  if (value === undefined) return null;
  const day = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(day.getTime()) ||
      day.toISOString().slice(0, 10) !== value) throw usage;
  return value;
}

async function main() {
  const { positionals, values: v } = parseArgs({
    allowPositionals: true, options: {
      text: { type: "string" }, name: { type: "string" }, from: { type: "string" },
      to: { type: "string" }, limit: { type: "string" }, confirm: { type: "string" },
    },
  });
  const [action, id] = positionals;
  let result = "";
  await moderate(async db => {
    if (action === "latest" || action === "search") {
      if (positionals.length !== 1 || v.confirm !== undefined) throw usage;
      const hasFilter = [v.text, v.name, v.from, v.to].some(s => s !== undefined);
      if ((action === "search") !== hasFilter) throw usage;
      const limit = Number(v.limit ?? 20);
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw usage;
      const from = date(v.from), to = date(v.to);
      if (from && to && from > to) throw usage;
      for (const term of [v.text, v.name]) {
        if (term !== undefined && (!term.trim() || term.length > 1024)) throw usage;
      }
      // Literal substrings, including % and _. Both dates are inclusive UTC.
      const rows = await db`
        SELECT id, created_at, status, message, name FROM sticky_notes.notes
        WHERE status <> 'deleted'
        AND strpos(lower(message), lower(${v.text ?? ""})) > 0
        AND strpos(lower(name), lower(${v.name ?? ""})) > 0
        AND (created_at AT TIME ZONE 'UTC')::date BETWEEN
          coalesce(${from}::date, '-infinity'::date) AND coalesce(${to}::date, 'infinity'::date)
        ORDER BY created_at DESC, id DESC LIMIT ${limit}`;
      // Delimit untrusted guest text and escape terminal controls.
      result = JSON.stringify(rows).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "");
      return;
    }
    if (action === "expire" && positionals.length === 1 && !Object.keys(v).length) {
      await db`SELECT sticky_notes.expire_submissions()`;
      result = "Expired submission markers removed.";
      return;
    }
    if (positionals.length !== 2 || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw usage;
    if (action !== "hide" && action !== "restore" && action !== "delete") throw usage;
    if (action === "delete" && v.confirm !== id) throw new Usage("Deletion requires --confirm followed by the same full note ID.");
    if (Object.keys(v).length !== (action === "delete" ? 1 : 0)) throw usage;
    const status = action === "hide" ? "hidden" : action === "restore" ? "visible" : "deleted";
    const [row] = await db`SELECT sticky_notes.moderate(${id}, ${status}) AS changed`;
    if (!row.changed) throw new Usage("No matching live note.");
    result = JSON.stringify({ id, status });
  });
  console.log(result);
}

main().catch(error => {
  console.error(error instanceof Usage ? error.message : "Moderation unavailable. Check the target and role.");
  process.exitCode = 1;
});
