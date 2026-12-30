import { readFileSync } from "node:fs";
import { fail, Usage } from "./local";
import { operatorTarget, operatorTransaction } from "./operator";

// Bootstrap only. Each shipped SQL file has its own outer transaction for
// standalone use. Here the whole set and grants share one checked transaction.
function body(file: string) {
  const sql = readFileSync(new URL("../../db/sticky-notes/" + file, import.meta.url), "utf8");
  const match = sql.match(/^(?:--[^\n]*\n)*BEGIN;\n([\s\S]+)\nCOMMIT;\s*$/);
  if (!match || /^(BEGIN|COMMIT|ROLLBACK);/m.test(match[1])) throw new Usage("Unexpected migration format.");
  return match[1];
}

async function run() {
  const restore = operatorTarget("migrate") === "local-restore";
  const db = restore ? "sticky_notes_restore" : "sticky_notes_qa";
  const [flag, name, ...rest] = process.argv.slice(2);
  const dry = flag === "--dry-run" && name === undefined;
  if (!dry && (flag !== "--confirm" || name !== db || rest.length)) throw new Usage("Confirm exact local database.");
  const blocks = ["001_hall", "002_submission_limits", "003_network_limits"].map(id => body("migrations/" + id + ".sql"));
  blocks.push(body(restore ? "grants-restore.sql" : "grants-qa.sql"));
  await operatorTransaction("migrate", dry, async tx => {
    const [row] = await tx`SELECT has_database_privilege(current_database(), 'CREATE') AS allowed,
      EXISTS (SELECT FROM pg_namespace WHERE nspname NOT IN ('public', 'information_schema')
        AND nspname !~ '^pg_') OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace) AS occupied`;
    if (row.occupied || !row.allowed) throw new Usage("Bootstrap requires an empty local database.");
    const roles = restore ? ["sticky_notes_recovery"] : ["sticky_notes_qa", "sticky_notes_moderator", "sticky_notes_backup"];
    const valid = await tx`SELECT rolname FROM pg_roles r WHERE rolname IN ${tx(roles)}
      AND rolcanlogin AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)`;
    if (valid.length !== roles.length) throw new Usage("Missing or privileged QA roles.");
    if (!dry) for (const block of blocks) await tx.unsafe(block).simple();
  });
  console.log(dry ? "Dry run: target and roles verified, no DDL." : "Local schema 003 and grants applied.");
}

run().catch(fail);
