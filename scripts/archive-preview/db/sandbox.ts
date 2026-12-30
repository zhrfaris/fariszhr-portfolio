import "server-only";
import postgres, { type TransactionSql } from "postgres";
import { integrated, operatorPreview } from "../target";

export const directHost="ep-hidden-flower-bsldppnb.c-7.ap-southeast-1.aws.neon.tech";
const poolHost="ep-hidden-flower-bsldppnb-pooler.c-7.ap-southeast-1.aws.neon.tech";

type Role = "archive_qa" | "sticky_notes_qa";

// Use only the verified pool. The direct host is reserved for the operator.
export function connection(role:Role, e=process.env) {
  if (!integrated(e) && !(role==="archive_qa" && operatorPreview(e))) throw Error("Sandbox disabled");
  const host=poolHost;
  return {
    host, port:5432, database:"neondb", username:role,
    password:role==="archive_qa" ? e.ARCHIVE_QA_PASSWORD! : e.NOTES_QA_PASSWORD!,
    ssl:{ rejectUnauthorized:true, minVersion:"TLSv1.2" as const, servername:host },
    max:2, idle_timeout:10, connect_timeout:5, max_lifetime:240, prepare:false,
    fetch_types:false, debug:false, onnotice:()=>{},
    connection:{ application_name:role },
  };
}

export function openSandbox(role:Role) {
  const options=connection(role);
  const db=postgres(options);
  async function check(tx:TransactionSql) {
    const current=connection(role);
    if (options.host!==current.host || current.password!==options.password) throw Error("Sandbox changed");
    await verifySession(tx, role);
    if (!integrated() && !(role==="archive_qa" && operatorPreview())) throw Error("Sandbox expired");
  }
  return {db,check};
}

// Derived from the reviewed 03 checks. Each assertion runs on the same
// transaction as the operation. No session markers set by the application.
export async function verifySession(tx:TransactionSql, role:Role) {
  await tx`SET LOCAL statement_timeout=5000`;
  await tx`SET LOCAL lock_timeout=2000`;
  await tx`SET LOCAL search_path=pg_catalog,pg_temp`;
  const [user]=await tx`SELECT session_user::text AS login`;
  if(user.login!==role) throw Error("Invalid sandbox login");
  await tx`DO $qa$
DECLARE
  cutoff constant timestamptz := '2026-12-31T04:00:00Z';
  dbid oid;
  actor record;
BEGIN
  IF session_user NOT IN ('sticky_notes_qa','archive_qa') OR current_user<>session_user OR current_database()<>'neondb'
     OR current_setting('neon.branch_id',true) IS DISTINCT FROM 'br-dark-field-bscvewo4'
     OR current_setting('neon.endpoint_id',true) IS DISTINCT FROM 'ep-hidden-flower-bsldppnb'
     OR NOT isfinite(cutoff) OR clock_timestamp()>=cutoff OR cutoff>clock_timestamp()+interval '24 hours'
  THEN RAISE EXCEPTION 'STOP: wrong login, database, compute or cutoff'; END IF;
  SELECT oid INTO dbid FROM pg_database WHERE datname=current_database() AND datdba=to_regrole('neondb_owner')
    AND datallowconn AND NOT datistemplate;
  IF shobj_description(dbid,'pg_database') IS NOT NULL
     OR EXISTS (SELECT FROM pg_roles WHERE rolcanlogin AND rolname NOT IN ('neondb_owner','cloud_admin','neon_service','archive_qa','sticky_notes_qa'))
  THEN RAISE EXCEPTION 'STOP: database comment or unexpected login'; END IF;
  IF dbid IS NULL OR EXISTS (SELECT FROM pg_database WHERE datname NOT IN ('neondb','postgres','template0','template1'))
     OR EXISTS (SELECT FROM pg_database WHERE datname IN ('postgres','template0','template1')
          AND (datdba IS DISTINCT FROM to_regrole('cloud_admin') OR datistemplate<>(datname IN ('template0','template1'))
          OR (datname='template0' AND datallowconn)))
  THEN RAISE EXCEPTION 'STOP: unexpected database topology'; END IF;
  IF NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='sticky_notes' AND nspowner=to_regrole('neondb_owner')
       AND obj_description(oid,'pg_namespace')='origin:qa:v2:shiny-violet-66187847:br-dark-field-bscvewo4:ep-hidden-flower-bsldppnb:studio')
    OR NOT EXISTS (SELECT FROM pg_namespace WHERE nspname='archive' AND nspowner=to_regrole('neondb_owner')
       AND obj_description(oid,'pg_namespace')='origin:qa:v2:shiny-violet-66187847:br-dark-field-bscvewo4:ep-hidden-flower-bsldppnb:archive')
    OR (SELECT count(*) FROM pg_roles WHERE rolname IN ('sticky_notes_qa','archive_qa'))<>2
  THEN RAISE EXCEPTION 'STOP: schema markers, owners or roles'; END IF;
  FOR actor IN SELECT * FROM pg_roles WHERE rolname IN ('sticky_notes_qa','archive_qa') LOOP
    IF actor.rolsuper OR actor.rolcreatedb OR actor.rolcreaterole OR actor.rolinherit OR actor.rolreplication
       OR actor.rolbypassrls OR NOT actor.rolcanlogin OR actor.rolconnlimit<>4
       OR actor.rolvaliduntil IS DISTINCT FROM cutoff
       OR EXISTS (SELECT FROM pg_auth_members WHERE member=actor.oid)
       OR EXISTS (SELECT FROM pg_database WHERE datdba=actor.oid OR has_database_privilege(actor.oid,oid,'CREATE'))
       OR EXISTS (SELECT FROM pg_namespace WHERE nspowner=actor.oid OR has_schema_privilege(actor.oid,oid,'CREATE'))
       OR EXISTS (SELECT FROM pg_class WHERE relowner=actor.oid)
       OR EXISTS (SELECT FROM pg_proc WHERE proowner=actor.oid)
       OR NOT has_database_privilege(actor.oid,dbid,'CONNECT')
       OR has_database_privilege(actor.oid,dbid,'TEMPORARY')
       OR has_schema_privilege(actor.oid,'sticky_notes','USAGE')<>(actor.rolname='sticky_notes_qa')
       OR has_schema_privilege(actor.oid,'archive','USAGE')<>(actor.rolname='archive_qa')
       OR EXISTS (SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname=CASE WHEN actor.rolname='archive_qa' THEN 'sticky_notes' ELSE 'archive' END
          AND c.relkind IN ('r','p','f','v','m') AND
           (has_any_column_privilege(actor.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
            OR has_table_privilege(actor.oid,c.oid,'DELETE,TRUNCATE,TRIGGER')))
    THEN RAISE EXCEPTION 'STOP: excessive or missing role privileges'; END IF;
  END LOOP;
  IF current_user='sticky_notes_qa' THEN
    IF has_any_column_privilege('sticky_notes_qa','sticky_notes.notes','UPDATE')
     OR has_table_privilege('sticky_notes_qa','sticky_notes.notes','DELETE,TRUNCATE')
     OR has_table_privilege('sticky_notes_qa','sticky_notes.limits','SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('sticky_notes_qa','sticky_notes.recent_submissions','SELECT,INSERT,UPDATE,DELETE')
     OR NOT has_function_privilege('sticky_notes_qa','sticky_notes.reserve_submission(text,text,text,text)','EXECUTE')
     OR has_function_privilege('sticky_notes_qa','sticky_notes.expire_submissions()','EXECUTE')
    THEN RAISE EXCEPTION 'STOP: unexpected note grants'; END IF;
  ELSIF has_column_privilege('archive_qa','archive.cards','body','UPDATE')
     OR has_table_privilege('archive_qa','archive.cards','DELETE,TRUNCATE')
     OR has_table_privilege('archive_qa','archive.limits','DELETE,TRUNCATE')
  THEN RAISE EXCEPTION 'STOP: unexpected app grants'; END IF;
  IF clock_timestamp()>=cutoff THEN RAISE EXCEPTION 'STOP: expired'; END IF;
END
$qa$`;
}
