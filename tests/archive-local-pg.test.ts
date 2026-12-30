// Opt-in, disposable socket cluster only. Never use connection URLs or hosted credentials.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { lstatSync } from "node:fs";
import { processWake } from "../scripts/archive-release/worker";
import { nativePool } from "../lib/sticky-notes/native";
import postgres from "postgres";
import { consumeWake, budgetAvailable, guardedStore, reserve, scoped } from "../lib/archive/release/database";
import { postcards } from "../lib/archive/postcards/service";
import { Conflict, Limited, PermanentlyRejected } from "../lib/archive/postcards/domain";
import { protect } from "../lib/archive/postcards/privacy";

const host = process.env.ARCHIVE_TEST_SOCKET;
test("disposable PostgreSQL roles, concurrent outbox, suppression, expiry and quotas", {skip:!host}, async t=>{
  assert.ok(host && host.startsWith("/") && !host.includes(",") && !process.env.VERCEL);
  assert.ok(lstatSync(host+"/.s.PGSQL.57492").isSocket());
  const db=(username:string)=>postgres({host,username,database:"neondb",port:57492,prepare:false,max:5});
  const pools:ReturnType<typeof nativePool>[]=[];
  const root=db("harness"), a=db("archive_api"), w=db("archive_worker");
  try {
    const [proof]=await root`SELECT inet_server_addr() IS NULL AND current_user='harness'
      AND current_setting('cluster_name')='archive_disposable_test' AS isolated`;
    assert.equal(proof.isolated,true);
    assert.match(host,/^\/[a-zA-Z0-9._/-]+$/);
    const tls=process.env.ARCHIVE_TEST_NATIVE_TLS==="1";
    const password=randomBytes(24).toString("hex");
    const params=(role:string)=>"dbname=neondb user="+role+" port=57492 connect_timeout=3 "+
      (tls ? "host=localhost hostaddr=127.0.0.1 sslmode=verify-full sslrootcert="+host+
        "/server.crt channel_binding=require require_auth=scram-sha-256 sslcertmode=disable "+
        "ssl_min_protocol_version=TLSv1.2 gssencmode=disable passfile=/dev/null password="+password :
        "host="+host+" sslmode=disable");
    if (tls) {
      assert.equal((await root`SELECT current_setting('listen_addresses') AS addr`)[0].addr,"127.0.0.1");
      // Throwaway credentials exist only inside this test process and cluster.
      for(const role of ["archive_api","archive_worker"])
        await root.unsafe("ALTER ROLE "+role+" PASSWORD '"+password+"'");
    }
    const make=(config:string)=>{
      const pool=nativePool(config);
      pools.push(pool);
      return pool;
    };
    const apiPool=make(params("archive_api")), workerPool=make(params("archive_worker"));
    const apiRun=scoped(apiPool,"archive_api"), workerRun=scoped(workerPool,"archive_worker");
    await assert.rejects(scoped(apiPool,"archive_worker")(async()=>0),/isolation failed/);
    if (tls) {
      const bad=params("archive_api");
      for(const [idx,cfg] of [bad.replace("host=localhost","host=wrong.invalid"),
          bad.replace("server.crt","wrong.crt"), bad.replace(password,"bad"),
          bad.replace("user=archive_api","user=no_scram")].entries()) {
        await assert.rejects(make(cfg).begin("read only",async()=>true),/transport unavailable/,"negative TLS case "+idx);
      }
      await assert.rejects(make("host="+host+" port=57492 dbname=neondb user=archive_api channel_binding=require require_auth=scram-sha-256").begin("read only",async()=>true),/transport unavailable/);
      const [proof]=await apiRun(tx=>tx`SELECT ssl, version FROM pg_stat_ssl WHERE pid=pg_backend_pid()`);
      assert.equal(proof.ssl,true);
      assert.match(String(proof.version),/^TLSv1\.[23]$/);
    }
    const time=new Date("2026-01-02T03:04:05.678Z"), bin=Buffer.from([0,92,255,39,0]);
    const big=BigInt("9223372036854775807"), payload={value:"雪",arr:[false,null,4]};
    const [typed]=await apiRun(tx=>tx`SELECT ${big}::int8 AS big, ${time}::timestamptz AS stamp,
      ${time}::timestamp AS wall, ${JSON.stringify(payload)}::jsonb AS payload,
      ${JSON.stringify(payload)}::json AS js, ${bin}::bytea AS bin,
      ${Buffer.alloc(0)}::bytea AS empty, ${null}::text AS absent, NULL::bytea AS missing,
      ${""}::text AS blank, ${true}::boolean AS yes, ${-12}::int4 AS n`);
    assert.deepEqual(typed,{big,stamp:time,wall:time,payload,js:payload,bin,empty:Buffer.alloc(0),
      absent:null,missing:null,blank:"",yes:true,n:-12});
    const [clock]=await apiRun(tx=>tx`SELECT ${"23:59:59.123456"}::time AS local_time,
      ${"09:30:00+07"}::timetz AS zoned, ${"-9223372036854775808"}::bigint AS min`);
    assert.deepEqual(clock,{local_time:"23:59:59.123456",zoned:"09:30:00+07",min:BigInt("-9223372036854775808")});
    await assert.rejects(apiRun(tx=>tx`SELECT ${"no\0nul"}::text`));
    await assert.rejects(apiRun(tx=>tx`SELECT ${Number.MAX_SAFE_INTEGER+1}::int8`));
    await assert.rejects(apiRun(tx=>tx`SELECT destination FROM archive.cards`),{code:"42501"});
    await assert.rejects(workerRun(tx=>tx`SELECT request_hash FROM archive.cards`),{code:"42501"});
    await root`GRANT CREATE ON DATABASE neondb TO archive_api`;
    await assert.rejects(apiRun(async()=>true),/isolation failed/);
    await root`REVOKE CREATE ON DATABASE neondb FROM archive_api`;

    const api=guardedStore(apiRun),worker=guardedStore(workerRun);
    const wake={nonce:randomUUID(),at:Date.now()};
    const consumed=await Promise.all(Array.from({length:8},()=>workerRun(tx=>consumeWake(tx,wake))));
    assert.equal(consumed.filter(Boolean).length,1);
    assert.equal(await workerRun(tx=>consumeWake(tx,{nonce:randomUUID(),at:Date.now()-60000})),false);
    assert.equal((await w`DELETE FROM archive.wakes WHERE nonce=${wake.nonce}`).count,0);
    await assert.rejects(a`SELECT * FROM archive.wakes`,{code:"42501"});
    const secret=randomBytes(32).toString("base64url");
    const vault=protect(secret);
    const claimRecovery = () => api.allow(
      {key:vault.tag("recovery-run","fixture"),limit:1,seconds:86400},
      {key:vault.tag("recovery-budget","day"),limit:76,seconds:86400});
    const claims=await Promise.allSettled(Array.from({length:8},claimRecovery));
    assert.equal(claims.filter(c=>c.status==="fulfilled").length,1);
    assert.ok(claims.every(c=>c.status==="fulfilled" || c.reason instanceof Limited));
    let calls=0;
    const mock={async send(){calls++;}};
    const page="https://example.invalid/archive/recipient";
    const web=postcards(api,secret,mock,page), jobs=postcards(worker,secret,mock,page,"Someone");
    const draft={number:"011",email:"test@example.invalid",name:"Test",message:"Synthetic"};
    const insert=(id=randomUUID())=>web.submit(draft,id,"synthetic");
    const empty=()=>root`TRUNCATE archive.cards,archive.limits,archive.attempts,archive.suppressed`;
    await empty();
    // Use the worker transaction path and HTTP contract, with no external request.
    const cycleEnv={ARCHIVE_CARD_KEY:secret,ARCHIVE_FREE_LIMIT:"40",
      ARCHIVE_SEND_KEY:"re_"+"x".repeat(20),ARCHIVE_FROM:"test@postcards.farisazhar.com",
      ARCHIVE_FEEDBACK:"enabled",ARCHIVE_READ:"enabled",ARCHIVE_DISPATCH:"enabled",ARCHIVE_PUBLIC:"enabled"};
    const pending=await insert();
    const keys:string[]=[];
    const stub:typeof fetch=async(_url,options)=>{
      keys.push(new Headers(options?.headers).get("Idempotency-Key")!);
      return keys.length===1 ? new Response(null,{status:503}) : Response.json({id:"simulated"});
    };
    const signed=()=>({nonce:randomUUID(),at:Date.now()});
    const probe={...signed(),probe:true};
    const closed={...cycleEnv,ARCHIVE_DISPATCH:undefined};
    assert.equal(await processWake(probe,cycleEnv,workerRun,stub),false);
    assert.equal(await processWake(probe,closed,workerRun,stub),true);
    assert.equal(await processWake(probe,closed,workerRun,stub),false);
    assert.equal(await api.status(pending.id),"queued");
    assert.equal(keys.length,0);
    // Only the two reserved simulator addresses, using the injected offline transport.
    const log=t.mock.method(console,"warn",()=>{});
    const sim={...closed,ARCHIVE_PUBLIC:undefined,ARCHIVE_READ:undefined,ARCHIVE_FEEDBACK:undefined,
      ARCHIVE_RESEND_SIMULATORS_UNTIL:new Date(Date.now()+3000000).toISOString()};
    const send={...signed(),probe:"simulate" as const}, seen:string[]=[];
    const fake:typeof fetch=async(url,req)=>{
      assert.equal(url,"https://api.resend.com/emails");
      const body=JSON.parse(String(req?.body));
      assert.equal(body.to.length,1);seen.push(body.to[0]);
      assert.equal(body.text,"The Archive automated feedback test.");
      return Response.json({id:"fixture"});
    };
    assert.equal(await processWake(send,cycleEnv,workerRun,fake),false);
    await assert.rejects(processWake({...send,...signed()},{...sim,ARCHIVE_FREE_LIMIT:"1"},workerRun,fake));
    assert.equal(await processWake(send,sim,workerRun,fake),true);
    assert.equal(await processWake(send,sim,workerRun,fake),false);
    await assert.rejects(processWake({...send,...signed()},sim,workerRun,fake));
    assert.deepEqual(seen,["bounced@resend.dev","complained@resend.dev"]);
    assert.equal(await api.status(pending.id),"queued");
    assert.equal((await root`SELECT count(*)::int AS n FROM archive.attempts`)[0].n,2);
    for (const address of ["unrelated@example.invalid",...seen]) {
      await apiRun(tx=>tx`INSERT INTO archive.suppressed(digest) VALUES(${vault.tag("suppression",address)})`);
      assert.equal(await processWake({...signed(),probe:"check"},sim,workerRun,fake),true);
    }
    assert.deepEqual(log.mock.calls.map(c=>c.arguments),[
      ["[archive-sim] accepted-1"],["[archive-sim] accepted-2"],["[archive-sim]","pending"],
      ["[archive-sim]","bounce-only"],["[archive-sim]","both"]]);
    assert.equal(seen.length,2);
    log.mock.restore();
    await root`TRUNCATE archive.attempts`;
    await assert.rejects(processWake({...send,...signed()},sim,workerRun,fake));
    assert.equal(seen.length,2);
    await root`TRUNCATE archive.suppressed`;
    const request=signed();
    assert.equal(await processWake(request,{...cycleEnv,ARCHIVE_DISPATCH:undefined},workerRun,stub),true);
    assert.equal(await processWake(request,cycleEnv,workerRun,stub),false);
    assert.equal(keys.length,0);
    assert.equal(await processWake(signed(),cycleEnv,workerRun,stub),true);
    assert.equal(await api.status(pending.id),"queued");
    await root`UPDATE archive.cards SET due_at=now()-interval '1 second'`;
    await root`UPDATE archive.attempts SET at_time=now()-interval '10 seconds'`;
    await processWake(signed(),cycleEnv,workerRun,stub);
    assert.equal(await api.status(pending.id),"sent");
    assert.deepEqual(keys,["archive/v1/"+pending.id,"archive/v1/"+pending.id]);
    assert.equal((await root`SELECT count(*)::int AS n FROM archive.attempts`)[0].n,2);
    assert.equal((await root`SELECT destination IS NULL AS purged FROM archive.cards`)[0].purged,true);
    await empty();
    const id=randomUUID();
    const copies=await Promise.all(Array.from({length:12},()=>insert(id)));
    assert.equal(new Set(copies.map(c=>c.id)).size,1);
    const first=copies[0].id;
    const token=vault.capability(first);
    assert.equal(await web.read(token),null);
    await assert.rejects(web.submit({...draft,message:"changed"},id,"synthetic"),Conflict);
    const results=await Promise.all(Array.from({length:12},()=>jobs.dispatch(first)));
    assert.equal(calls,1);
    assert.equal(results.filter(s=>s==="sent").length,1);
    assert.equal((await insert(id)).state,"sent");
    for (let i=0;i<2;i++) assert.equal((await web.read(token))?.number,"011");
    assert.equal((await root`SELECT destination IS NULL AS purged FROM archive.cards`)[0].purged,true);
    await assert.rejects(a`SELECT destination FROM archive.cards`,{code:"42501"});
    await assert.rejects(a`UPDATE archive.cards SET state='sent'`,{code:"42501"});
    await assert.rejects(w`SELECT request_hash FROM archive.cards`,{code:"42501"});
    assert.equal((await w`DELETE FROM archive.cards`).count,0);
    await root`UPDATE archive.cards SET created_at=now()-interval '31 days',expires_at=now()-interval '1 day'`;
    assert.equal(await web.read(token),null);
    assert.equal((await worker.cleanup()).cards,1);
    await empty();
    const receipt=await insert();
    const old=await worker.claim(receipt.id);
    assert.ok(old);
    await root`UPDATE archive.cards SET due_at=now()-interval '1 second'`;
    const renewed=await worker.claim(receipt.id);
    assert.ok(renewed && old.lease!==renewed.lease);
    assert.equal(await worker.finish(old,"sent"),false);
    assert.equal(await worker.finish(renewed,"queued"),true);
    await root`UPDATE archive.cards SET created_at=now()-interval '25 hours',expires_at=now()+interval '28 days'`;
    assert.equal((await worker.cleanup()).abandoned,1);
    assert.equal(await api.status(receipt.id),"failed");
    await empty();
    const outcomes=await Promise.allSettled(Array.from({length:8},()=>insert()));
    assert.equal(outcomes.filter(o=>o.status==="fulfilled").length,3);
    for(const o of outcomes) if(o.status==="rejected") assert.ok(o.reason instanceof Limited);
    assert.equal((await root`SELECT count(*)::int AS n FROM archive.cards`)[0].n,3);
    await root`UPDATE archive.limits SET resets=now()-interval '1 second'`;
    assert.equal((await worker.cleanup()).buckets,3);
    const recipient=vault.tag("suppression",draft.email);
    const debit=(cap=1240)=>workerRun(tx=>reserve(tx,recipient,cap));
    const pair=await Promise.allSettled([debit(),debit()]);
    assert.equal(pair.filter(o=>o.status==="fulfilled").length,1);
    assert.equal((await w`DELETE FROM archive.attempts`).count,0);
    await root`UPDATE archive.attempts SET at_time=now()-interval '2 hours'`;
    await assert.rejects(debit(1),Limited);
    await root`INSERT INTO archive.attempts SELECT now()-interval '1 hour' FROM generate_series(1,39)`;
    await assert.rejects(debit(),Limited);
    assert.equal(await workerRun(tx=>budgetAvailable(tx,1240)),false);
    await root`UPDATE archive.attempts SET at_time=now()-interval '32 days'`;
    assert.equal((await w`DELETE FROM archive.attempts`).count,40);
    for(let i=0;i<2;i++) await apiRun(tx=>tx`INSERT INTO archive.suppressed VALUES(${recipient}) ON CONFLICT DO NOTHING`);
    await assert.rejects(debit(),PermanentlyRejected);
    await empty();
  } finally { pools.forEach(p=>p.end()); await Promise.all([root.end(),a.end(),w.end()]); }
});
