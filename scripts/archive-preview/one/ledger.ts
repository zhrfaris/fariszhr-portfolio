import "server-only";
import { openSandbox } from "../db/sandbox";
import { protect } from "../../../lib/archive/postcards/privacy";
import { Limited } from "../../../lib/archive/postcards/domain";
import type { Quota } from "../../../lib/archive/postcards/store";
import type { Result } from "./dispatch";
import { pins } from "./pins";

type Op="login"|"reserve"|"read"|Result;
let pool:ReturnType<typeof openSandbox>|undefined;
export function limits(op:"submit"|"view",ip:string):Quota[] {
  const vault=protect(process.env.ARCHIVE_PREVIEW_KEY!);
  const quota=(scope:string,value:string,limit:number,seconds:number)=>
    ({key:vault.tag("rate/"+scope,value),limit,seconds});
  if(op==="view") return [quota(op,ip,120,60)];
  return [quota(op,ip,30,60),quota("source",ip,5,600),
    quota("recipient",process.env.ARCHIVE_OWNER!,3,86400),quota("total","all",40,86400)];
}

export async function ledger(p:ReturnType<typeof pins>,op:Op,digest:Buffer,quotas:Quota[]=[]) {
  const {db,check}=pool??=openSandbox("archive_qa");
  return db.begin(async tx=>{
    await check(tx);
    await tx`SET LOCAL synchronous_commit=on`;
    await tx`DO $access$
DECLARE
 o oid:=to_regrole('archive_once_owner');
 n oid:='archive_once'::regnamespace;
 r oid:='archive_once.postcard_once_v1'::regclass;
 f oid:='archive_once.gate(text,text,text,bigint,bigint,text,bytea)'::regprocedure;
BEGIN
 IF o IS NULL OR NOT EXISTS(SELECT FROM pg_roles WHERE oid=o AND NOT (rolcanlogin OR rolinherit OR rolcreatedb
    OR rolcreaterole OR rolsuper OR rolreplication OR rolbypassrls))
  OR EXISTS(SELECT FROM pg_auth_members WHERE member=o OR (roleid=o AND member<>'neondb_owner'::regrole))
  OR NOT EXISTS(SELECT FROM pg_namespace WHERE oid=n AND nspowner=o)
  OR NOT EXISTS(SELECT FROM pg_class WHERE oid=r AND relowner=o AND relkind='r' AND relpersistence='p' AND NOT relrowsecurity)
  OR EXISTS(SELECT FROM pg_trigger WHERE tgrelid=r)
  OR EXISTS(SELECT FROM pg_rewrite WHERE ev_class=r)
  OR NOT EXISTS(SELECT FROM pg_index WHERE indrelid=r AND indisprimary AND indisvalid AND indkey='1'::int2vector)
  OR (SELECT count(*) FROM pg_proc WHERE pronamespace=n)<>1
  OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=f AND proowner=o AND prosecdef AND proisstrict
    AND encode(sha256(convert_to(prosrc,'UTF8')),'hex')='1fa9d0f16c445a97faccf1f8fb1202b1cc3ecef8368a425a010bdf4cba463ced'
    AND proconfig=ARRAY['search_path=pg_catalog, pg_temp'])
  OR EXISTS(SELECT FROM pg_namespace, LATERAL aclexplode(coalesce(nspacl,acldefault('n',nspowner))) WHERE oid=n AND grantee<>o
    AND (grantee<>'archive_qa'::regrole OR privilege_type<>'USAGE' OR is_grantable))
  OR EXISTS(SELECT FROM pg_proc, LATERAL aclexplode(coalesce(proacl,acldefault('f',proowner))) WHERE oid=f AND grantee<>o
    AND (grantee<>'archive_qa'::regrole OR privilege_type<>'EXECUTE' OR is_grantable))
  OR EXISTS(SELECT FROM pg_class, LATERAL aclexplode(coalesce(relacl,acldefault('r',relowner))) WHERE oid=r AND grantee<>o)
  OR EXISTS(SELECT FROM pg_attribute WHERE attrelid=r AND attacl IS NOT NULL)
  OR NOT has_schema_privilege('archive_qa',n,'USAGE') OR NOT has_function_privilege('archive_qa',f,'EXECUTE')
  OR has_schema_privilege('sticky_notes_qa',n,'USAGE') OR has_function_privilege('sticky_notes_qa',f,'EXECUTE')
 THEN RAISE EXCEPTION 'STOP: one-shot privilege or object drift'; END IF;
END $access$;`;
    if(op==="reserve") {
      const [mock]=await tx`SELECT count(*)=1 AND bool_and(state='sent' AND attempts=1 AND destination IS NULL AND lease IS NULL) AS drained FROM archive.cards`;
      if(!mock.drained) throw Error("Not drained");
    }
    for(const {key,seconds,limit} of quotas) {
      const rows=await tx`INSERT INTO archive.limits AS l(bucket,hits,resets)
        VALUES(${key},1,now()+make_interval(secs=>${seconds}))
        ON CONFLICT(bucket) DO UPDATE SET hits=CASE WHEN l.resets<=now() THEN 1 ELSE l.hits+1 END,
         resets=CASE WHEN l.resets<=now() THEN excluded.resets ELSE l.resets END
        WHERE l.resets<=now() OR l.hits<${limit} RETURNING hits`;
      if(rows.length!==1) throw new Limited();
    }
    const [row]=await tx`SELECT archive_once.gate(${op},${p.sha},${p.host},${p.start},${p.end},${p.scope},${digest}) AS ok`;
    // Read misses count against the shared limiter. Losing send attempts roll back.
    if(!row.ok && op!=="read") throw Error("Closed");
    return row.ok===true;
  });
}
