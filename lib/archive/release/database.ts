import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nativePool, type NativeQuery as Query, type NativeTransactions as Transactions } from "../../sticky-notes/native";
import { postgresStore, type CardStore } from "../postcards/store";
import { Limited, PermanentlyRejected } from "../postcards/domain";
import { credentials, type Role } from "./credentials";

export function connect(role:Role) {
  const u=credentials(role,process.env);
  // Dedicated direct endpoint only. Prevent libpq service files or hostaddr overriding
  // the verified target. Do not fall back to password-only or OS trust stores.
  if (createHash("sha256").update(u.hostname).digest("hex")!==
      "4b949266ae1a9f92e023d8e496390b75d8f844532d0af30cec94723fdb3ecc24" ||
      !/^ep-[a-z0-9-]+\.c-[0-9]+\.ap-southeast-1\.aws\.neon\.tech$/.test(u.hostname) ||
      Object.keys(process.env).some(k=>/^PG[A-Z_]+$/.test(k)))
    throw Error("Archive database unavailable");
  const roots=join(process.cwd(),"vendor/studio-pq/roots.crt");
  if (!/^[/a-zA-Z0-9._-]+$/.test(roots) ||
      createHash("sha256").update(readFileSync(roots)).digest("hex")!==
      "15783a17671365196e5e4ba6ddea3132df72538fef70be91bbd91f45c85c170f")
    throw Error("Unverified trust store");
  const password=decodeURIComponent(u.password).replace(/[\\']/g,"\\$&");
  const pool=nativePool([
    "host="+u.hostname, "port=5432", "dbname=neondb", "user="+role, "password='"+password+"'",
    "sslmode=verify-full", "sslrootcert="+roots, "sslcertmode=disable", "ssl_min_protocol_version=TLSv1.2",
    "channel_binding=require", "require_auth=scram-sha-256", "gssencmode=disable", "client_encoding=UTF8",
    "connect_timeout=4", "tcp_user_timeout=6000", "passfile=/dev/null",
  ].join(" "));
  return {
    end: pool.end,
    begin<T>(mode:Parameters<Transactions["begin"]>[0], body:(tx:Query)=>Promise<T>) {
      return pool.begin(mode,async tx=>{
        // Neon terminates client TLS at the proxy. The pinned libpq settings above
        // verify that connection. pg_stat_ssl describes only the backend hop.
        const [target]=await tx`SELECT current_setting('neon.project_id',true) AS project,
          current_setting('neon.branch_id',true) AS branch,
          current_setting('neon.endpoint_id',true) AS endpoint`;
        if (!target || createHash("sha256")
          .update(JSON.stringify([target.project,target.branch,target.endpoint])).digest("hex")!==
          "5bf93ef1b2a3ae1605ab180522222b399058b39e4e6bfb749c4bce29f0e59ffa") throw Error("Archive target unavailable");
        return body(tx);
      });
    },
  };
}

export function scoped(db:Transactions,role:Role) {
  return <T>(work:(tx:Query)=>PromiseLike<T>)=>db.begin("isolation level read committed",async tx=>{
    await tx`SET LOCAL statement_timeout = '5s'`;
    await tx`SET LOCAL lock_timeout = '3s'`;
    await tx`SET LOCAL idle_in_transaction_session_timeout = '10s'`;
    await tx`SET LOCAL bytea_output = 'hex'`;
    await tx`SET LOCAL timezone = 'UTC'`;
    await tx`SET LOCAL datestyle = 'ISO, YMD'`;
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
    if (row?.safe !== true) throw Error("Archive database isolation failed");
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
export async function budgetAvailable(tx:Query, cap:number) {
  const [row]=await tx`SELECT count(*) FILTER (WHERE at_time>now()-interval '1 second')=0 AND
    count(*) FILTER (WHERE at_time>now()-interval '24 hours')<40 AND count(*)<${cap} AS available
    FROM archive.attempts WHERE at_time>now()-interval '31 days'`;
  return row.available === true;
}

// Serialize reservations across every worker. Do not return failed-call credits.
// A rolling window prevents a burst over a fixed-window boundary.
export async function reserve(tx:Query, recipient:Buffer, cap:number) {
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

export async function consumeWake(tx:Query, signed:{nonce:string;at:number}) {
  const result=await tx`INSERT INTO archive.wakes(nonce)
    SELECT ${signed.nonce}::uuid WHERE abs(extract(epoch FROM clock_timestamp())*1000 - ${signed.at}::bigint)<=30000
    ON CONFLICT DO NOTHING RETURNING nonce`;
  return result.length === 1;
}
