import postgres, { type TransactionSql } from "postgres";
import { postgresStore, type CardStore } from "../postcards/store";
import { Limited, PermanentlyRejected } from "../postcards/domain";

type Role = "archive_api" | "archive_worker";
export function credentials(role:Role, env:Record<string,string|undefined>) {
  try {
    const u = new URL(env.ARCHIVE_DATABASE_URL || "");
    if (u.protocol !== "postgresql:" || !u.password || u.username !== role ||
      u.hostname !== env.ARCHIVE_DATABASE_HOST || !/^[a-z0-9.-]+$/.test(u.hostname) ||
      u.pathname !== "/neondb" || u.hash || u.search !== "?sslmode=verify-full" ||
      (u.port && u.port !== "5432")) throw Error();
    decodeURIComponent(u.password);
    return u;
  } catch { throw Error("Archive database unavailable"); }
}

export function connect(role:Role) {
  const u=credentials(role,process.env);
  return postgres({host:u.hostname,port:5432,database:"neondb",username:role,
      password:decodeURIComponent(u.password),ssl:{rejectUnauthorized:true,servername:u.hostname},
      max:2,prepare:false,connect_timeout:4,idle_timeout:10,onnotice:()=>{},
      connection:{statement_timeout:5000,lock_timeout:3000}});
}

export function scoped(db:postgres.Sql,role:Role) {
  return <T>(work:(tx:TransactionSql)=>Promise<T>)=>db.begin(async tx=>{
    await tx`SET LOCAL search_path = pg_catalog`;
    const [row] = await tx`SELECT current_user = ${role} AND session_user = current_user
      AND current_database() = 'neondb'
      AND NOT (r.rolinherit OR r.rolsuper OR r.rolbypassrls OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication)
      AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member=r.oid)
      AND NOT has_database_privilege(current_database(),'CREATE,TEMP')
      -- Dedicated project. Even a second application DB with CONNECT revoked is disallowed.
      -- Provider maintenance/catalog DBs need a separate, read-only inventory before activation.
      AND NOT EXISTS (SELECT FROM pg_database d WHERE d.datdba=r.oid OR
        (d.datname <> current_database() AND NOT (
          (d.datname IN ('template0','template1') AND d.datistemplate) OR
          (d.datname='postgres' AND NOT d.datistemplate) OR
          (d.datname='neon_maintenance' AND NOT has_database_privilege(d.oid,'CONNECT'))
        )))
      AND NOT EXISTS (SELECT FROM pg_namespace n WHERE has_schema_privilege(n.oid,'CREATE')
        OR (n.nspname NOT IN ('pg_catalog','information_schema','archive') AND has_schema_privilege(n.oid,'USAGE')))
      AND has_schema_privilege('archive','USAGE')
      AND NOT has_column_privilege('archive.cards','body','UPDATE')
      AND NOT has_column_privilege('archive.cards','expires_at','UPDATE')
      AND NOT has_table_privilege('archive.cards','TRUNCATE,TRIGGER')
      AND NOT has_table_privilege('archive.suppressed','TRUNCATE,DELETE,UPDATE')
      AND has_column_privilege('archive.cards','destination','SELECT') = ${role==='archive_worker'}
      AND has_column_privilege('archive.cards','request_hash','SELECT') = ${role==='archive_api'}
      AND has_column_privilege('archive.suppressed','digest','INSERT') = ${role==='archive_api'}
      AND has_column_privilege('archive.attempts','at_time','INSERT') = ${role==='archive_worker'}
      AND row_security_active('archive.wakes'::regclass)
      AND has_column_privilege('archive.wakes','nonce','INSERT') = ${role==='archive_worker'}
      AND row_security_active('archive.cards'::regclass) AND row_security_active('archive.attempts'::regclass)
      AND has_any_column_privilege('archive.cards','INSERT') = ${role==='archive_api'}
      AND has_table_privilege('archive.cards','DELETE') = ${role==='archive_worker'}
      AND has_column_privilege('archive.cards','state','UPDATE') = ${role==='archive_worker'}
      AS safe FROM pg_roles r WHERE r.rolname=current_user`;
    if (!row?.safe) throw Error("Archive database isolation failed");
    return work(tx);
  });
}

export function guardedStore(run:ReturnType<typeof scoped>):CardStore {
  return {
    allow:(q,...rest)=>run(tx=>postgresStore(tx).allow(q,...rest)),
    insert:(entry,quotas)=>run(tx=>postgresStore(tx).insert(entry,quotas)),
    status:id=>run(tx=>postgresStore(tx).status(id)),
    claim:id=>run(tx=>postgresStore(tx).claim(id)),
    find:key=>run(tx=>postgresStore(tx).find(key)),
    finish:(job,result)=>run(tx=>postgresStore(tx).finish(job,result)),
    cleanup:()=>run(tx=>postgresStore(tx).cleanup()),
  };
}

// Avoid leasing and exhausting jobs while the provider budget is already full.
// This is a scheduling hint. The locked reservation below remains authoritative.
export async function budgetAvailable(tx:TransactionSql, cap:number) {
  const [row]=await tx`SELECT count(*) FILTER (WHERE at_time>now()-interval '1 second')=0 AND
    count(*) FILTER (WHERE at_time>now()-interval '24 hours')<40 AND count(*)<${cap} AS available
    FROM archive.attempts WHERE at_time>now()-interval '31 days'`;
  return row.available === true;
}

// Serialize reservations across every worker. Do not return failed-call credits.
// A rolling window prevents a burst over a fixed-window boundary.
export async function reserve(tx:TransactionSql, recipient:Buffer, cap:number) {
  if (!Number.isSafeInteger(cap) || cap<1 || cap>1240) throw new Limited();
  await tx`SELECT pg_advisory_xact_lock(194821,1)`;
  const [row] = await tx`SELECT
    EXISTS (SELECT FROM archive.suppressed WHERE digest=${recipient}) AS blocked,
    count(*) FILTER (WHERE at_time>now()-interval '1 second')=0 AND
    count(*) FILTER (WHERE at_time>now()-interval '24 hours')<40 AND count(*)<${cap} AS available
    FROM archive.attempts WHERE at_time>now()-interval '31 days'`;
  if (row.blocked) throw new PermanentlyRejected();
  if (!row.available) throw new Limited();
  await tx`INSERT INTO archive.attempts(at_time) VALUES(clock_timestamp())`;
}

export async function consumeWake(tx:TransactionSql, signed:{nonce:string;at:number}) {
  const result=await tx`INSERT INTO archive.wakes(nonce)
    SELECT ${signed.nonce}::uuid WHERE abs(extract(epoch FROM clock_timestamp())*1000 - ${signed.at}::bigint)<=30000
    ON CONFLICT DO NOTHING RETURNING nonce`;
  return result.length === 1;
}
