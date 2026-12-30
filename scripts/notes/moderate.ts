import { parseArgs } from "node:util";
import { postgresRepository } from "../../lib/sticky-notes/postgres";
import { fail, localDb, Usage } from "./local";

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
  const db = localDb("moderate");
  try {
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
      console.log(JSON.stringify(rows).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ""));
      return;
    }
    if (action === "expire" && positionals.length === 1 && !Object.keys(v).length) {
      await db`SELECT sticky_notes.expire_submissions()`;
      console.log("Expired submission markers removed.");
      return;
    }
    if (positionals.length !== 2 || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw usage;
    if (action !== "hide" && action !== "restore" && action !== "delete") throw usage;
    if (action === "delete" && v.confirm !== id) throw new Usage("Deletion requires --confirm followed by the same full note ID.");
    if (Object.keys(v).length !== (action === "delete" ? 1 : 0)) throw usage;
    const status = action === "hide" ? "hidden" : action === "restore" ? "visible" : "deleted";
    if (!await postgresRepository(db).moderate(id, status)) throw new Usage("No matching live note.");
    console.log(JSON.stringify({ id, status }));
  } finally {
    await db.end();
  }
}

main().catch(fail);
