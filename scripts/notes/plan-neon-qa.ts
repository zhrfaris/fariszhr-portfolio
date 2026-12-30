// Offline SQL renderer only. No driver, network, env lookups or database execution.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { qa } from "../../lib/sticky-notes/qa-target";

const sources = [
  ["001_hall.sql", "0e411f82598ee0abe5f32bfa2a9e9ab26a7228b38ed82b15ef3b19310cbec481"],
  ["002_submission_limits.sql", "4894868697794d0e8162436ca80d42ed03dd62e5a719761cfcb6e0fb31680723"],
  ["003_network_limits.sql", "8860fc619688915100518e476923a45287c1c52b8ff3e56ab32b0480d2bf7063"],
];

function migration([name, digest]: string[]) {
  const sql = readFileSync(new URL("../../db/sticky-notes/migrations/" + name, import.meta.url), "utf8");
  const body = sql.match(/^(?:--[^\n]*\n)*BEGIN;\n([\s\S]+)\nCOMMIT;\s*$/)?.[1];
  if (!body || createHash("sha256").update(sql).digest("hex") !== digest)
    throw Error("Migration changed. Review the plan before rendering.");
  return "-- " + name + "\n" + body;
}

const [action, confirm, ...extra] = process.argv.slice(2);
if (!["preflight", "bootstrap", "backup", "rollback"].includes(action) ||
    confirm !== qa.branch || extra.length) throw Error("Expected an action and the exact reviewed QA branch ID.");

const mustConnect = action !== "rollback";
const initial = action === "preflight" || action === "bootstrap";
const roles = action === "backup" ? "'sticky_notes_qa_migrator','sticky_notes_backup'"
  : "'sticky_notes_qa_migrator','sticky_notes_qa'";

const guard = `-- QA only. Verify ${qa.project}, ${qa.name}, ${qa.host} in Neon first.
BEGIN${action === "preflight" ? " READ ONLY" : ""};
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DO $guard$
DECLARE
  target oid := (SELECT oid FROM pg_database WHERE datname = current_database());
  actor record;
BEGIN
  IF current_database() <> 'sticky_notes_qa' OR current_user <> 'sticky_notes_qa_migrator'
     OR session_user <> current_user OR inet_server_addr() IS NULL
     OR current_setting('studio.qa_branch',true) IS DISTINCT FROM '${qa.branch}'
     OR nullif(current_setting('neon.branch_id',true),'') IS NOT NULL
        AND current_setting('neon.branch_id',true) <> '${qa.branch}'
     OR NOT EXISTS (SELECT FROM pg_stat_ssl WHERE pid = pg_backend_pid() AND ssl)
  THEN RAISE EXCEPTION 'Unexpected connection or QA marker'; END IF;

  IF (SELECT count(*) FROM pg_roles WHERE rolname IN (${roles})) <> 2
  THEN RAISE EXCEPTION 'Missing QA roles'; END IF;
  FOR actor IN SELECT * FROM pg_roles WHERE rolname IN (${roles}) LOOP
    IF actor.rolsuper OR actor.rolcreatedb OR actor.rolcreaterole OR actor.rolreplication
       OR actor.rolbypassrls OR (NOT actor.rolcanlogin AND ${mustConnect})
       OR EXISTS (SELECT FROM pg_auth_members WHERE member = actor.oid)
       OR EXISTS (SELECT FROM pg_database WHERE datdba = actor.oid)
       OR NOT EXISTS (SELECT FROM pg_db_role_setting WHERE setdatabase = target
                      AND setrole = actor.oid AND 'studio.qa_branch=${qa.branch}' = ANY(setconfig))
       OR (NOT has_database_privilege(actor.oid,target,'CONNECT') AND ${mustConnect})
       OR (actor.rolname <> current_user AND
           (has_database_privilege(actor.oid,target,'CREATE,TEMPORARY')
            OR EXISTS (SELECT FROM pg_namespace WHERE has_schema_privilege(actor.oid,oid,'CREATE'))
            OR EXISTS (SELECT FROM pg_class WHERE relowner = actor.oid)
            OR EXISTS (SELECT FROM pg_proc WHERE proowner = actor.oid)))
    THEN RAISE EXCEPTION 'Unverified QA privileges or missing role marker'; END IF;
  END LOOP;
${initial ? `  IF NOT has_database_privilege(target,'CREATE') OR to_regnamespace('sticky_notes') IS NOT NULL
     OR to_regnamespace('archive') IS NOT NULL OR EXISTS (
       SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname <> 'information_schema' AND n.nspname !~ '^pg_' AND c.relkind IN ('r','p','f','m','v','S'))
  THEN RAISE EXCEPTION 'Expected an empty QA database'; END IF;`
  : `  IF NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='sticky_notes'
                 AND nspowner = current_user::regrole)
  THEN RAISE EXCEPTION 'Unexpected QA schema owner'; END IF;`}
END
$guard$;`;

const permissions = [
  "USAGE ON SCHEMA sticky_notes",
  "EXECUTE ON FUNCTION sticky_notes.footprint(float8,float8,float8,float8,float8)",
  "EXECUTE ON FUNCTION sticky_notes.reserve_submission(text,text,text,text)",
  "SELECT, UPDATE (desktop_next,mobile_next) ON sticky_notes.allocator",
  "SELECT, INSERT (request_id,message,name,desktop_x,desktop_y,desktop_angle,desktop_height,mobile_x,mobile_y,mobile_angle,mobile_height) ON sticky_notes.notes",
];
const plans = {
  preflight: "SELECT 'Preflight passed' AS result;\nROLLBACK;",
  bootstrap: action === "bootstrap" ? [
    ...sources.map(migration),
    "REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA sticky_notes FROM PUBLIC;",
    ...permissions.map(item => "GRANT " + item + " TO sticky_notes_qa;"),
    `DO $check$
BEGIN
  IF EXISTS (SELECT FROM sticky_notes.notes) OR EXISTS (SELECT FROM sticky_notes.recent_submissions)
     OR (SELECT count(*) FROM sticky_notes.allocator WHERE desktop_next=0 AND mobile_next=0) <> 1
     OR (SELECT count(*) FROM sticky_notes.limits WHERE sender_minute=3 AND sender_hour=20
         AND network_minute=36 AND network_hour=180 AND global_minute=60 AND global_hour=600) <> 1
     OR (SELECT count(*) FROM pg_constraint WHERE conrelid='sticky_notes.notes'::regclass
         AND contype='x' AND convalidated) <> 2
     OR has_function_privilege('sticky_notes_qa','sticky_notes.reserve_submission(text,text)','EXECUTE')
     OR has_any_column_privilege('sticky_notes_qa','sticky_notes.notes','UPDATE')
     OR has_table_privilege('sticky_notes_qa','sticky_notes.notes','DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'Unexpected bootstrap state'; END IF;
END
$check$;
COMMIT;`,
  ].join("\n") : "",
  backup: `GRANT USAGE ON SCHEMA sticky_notes TO sticky_notes_backup;
GRANT SELECT ON sticky_notes.notes, sticky_notes.allocator TO sticky_notes_backup;
COMMIT;`,
  rollback: [
    ...permissions.map(item => "REVOKE " + item + " FROM sticky_notes_qa;"),
    `DO $rollback$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='sticky_notes_backup') THEN
    REVOKE SELECT ON sticky_notes.notes, sticky_notes.allocator FROM sticky_notes_backup;
    REVOKE USAGE ON SCHEMA sticky_notes FROM sticky_notes_backup;
  END IF;
END
$rollback$;
COMMIT;`,
  ].join("\n"),
};

process.stdout.write(guard + "\n" + plans[action as keyof typeof plans] + "\n");
