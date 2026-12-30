// Workstation only. No moderator secret is available to the app.
import { parseArgs } from "node:util";
import { lstatSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { endpointId, studioBranch, studioHost, unsafeTransport } from "../../lib/sticky-notes/config";
import type { Query } from "../../lib/sticky-notes/native";

class Usage extends Error {}

async function moderate(run: (db: Query) => Promise<void>) {
  const e = process.env;
  if (e.VERCEL || e.VERCEL_ENV || e.VERCEL_TARGET_ENV || e.VERCEL_URL || unsafeTransport(e) ||
      e.STUDIO_NOTES_PASSWORD || e.STUDIO_NOTES_SENDER_SECRET || e.STUDIO_BACKUP_PASSWORD) throw Error();
  const {verify} = await import("../../lib/sticky-notes/session");
  const socket = e.STUDIO_NOTES_SOCKET;
  if (socket) {
    const dir = lstatSync(socket);
    if (!/^\/tmp\/studio-notes-[a-zA-Z0-9]+$/.test(socket) || e.STUDIO_MODERATOR_PASSWORD ||
        e.CREDENTIALS_DIRECTORY || e.STUDIO_MODERATOR_HOST || e.STUDIO_NOTES_ENDPOINT || e.STUDIO_NOTES_BRANCH ||
        !dir.isDirectory() || dir.uid !== process.getuid?.() || (dir.mode & 0o077)) throw Error();
    const client = postgres({ username:"studio_notes_moderator", database:"studio_notes", port:5432,
      host:socket, max:1, connect_timeout:5, prepare:false, fetch_types:false, ssl:false, onnotice:()=>{} });
    try {
      await client.begin(async tx => {
        await verify(tx, {kind:"local",socket}, "studio_notes_moderator");
        await run(tx);
      });
    } finally { await client.end(); }
    return;
  }

  if (e.STUDIO_MODERATOR_HOST !== studioHost || e.STUDIO_NOTES_BRANCH !== studioBranch ||
      e.STUDIO_NOTES_ENDPOINT !== endpointId || e.STUDIO_NOTES_POOL_HOST) throw Error();
  let password = e.STUDIO_MODERATOR_PASSWORD;
  if (e.CREDENTIALS_DIRECTORY) {
    if (password || process.argv.length !== 3 || process.argv[2] !== "expire") throw Error();
    const path = e.CREDENTIALS_DIRECTORY + "/moderator";
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 130 || stat.uid !== process.getuid?.() || (stat.mode & 0o077)) throw Error();
    password = readFileSync(path,"utf8").replace(/\r?\n$/, "");
  }
  if (!password) throw Error();
  const {openDirect} = await import("../../lib/sticky-notes/direct");
  const client = openDirect("studio_notes_moderator",password);
  try {
    await client.begin("isolation level read committed", async tx => {
      await verify(tx, {kind:"production",host:studioHost,endpoint:endpointId,branch:studioBranch,password},
        "studio_notes_moderator");
      await run(tx);
    });
  } finally { client.end(); }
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
          coalesce(nullif(${from ?? ""}::text,'')::date, '-infinity'::date) AND
          coalesce(nullif(${to ?? ""}::text,'')::date, 'infinity'::date)
        ORDER BY created_at DESC, id DESC LIMIT ${limit}`;
      // Delimit untrusted guest text and escape terminal controls.
      result = JSON.stringify(rows).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "");
      return;
    }
    if (action === "expire" && positionals.length === 1 && !Object.keys(v).length) {
      // Only one sweep at a time, including a simultaneous manual invocation.
      const [lock] = await db`SELECT pg_try_advisory_xact_lock(176669, 1) AS acquired`;
      if (lock.acquired !== true) throw Error();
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
