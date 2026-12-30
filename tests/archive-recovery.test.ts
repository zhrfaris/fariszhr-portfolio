import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { recover } from "../lib/archive/release/recovery";
import { authenticate, simulatorWindow } from "../lib/archive/release/wake";
import { Limited } from "../lib/archive/postcards/domain";

const time = Date.now();
const worker = "fariszhr-archive-worker.vercel.app";
const keys = generateKeyPairSync("ed25519");
const env = {
  VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
  ARCHIVE_RECOVERY: "enabled", ARCHIVE_RECOVERY_SCHEDULE_ID: "fixture",
  ARCHIVE_CARD_KEY: randomBytes(32).toString("base64url"),
  ARCHIVE_DATABASE_URL: "postgresql://archive_api:fixture@db.invalid/neondb?sslmode=verify-full",
  ARCHIVE_DATABASE_HOST: "db.invalid", ARCHIVE_DB_VERIFIED: "yes",
  ARCHIVE_WORKER_HOST: worker, ARCHIVE_WORKER_VERIFIED: "yes",
  ARCHIVE_PUBLIC: "enabled", ARCHIVE_READ: "enabled", ARCHIVE_PUBLIC_SHA256: "a".repeat(64),
  ARCHIVE_WAKE_SIGN: keys.privateKey.export({ format: "der", type: "pkcs8" }).toString("base64")
};
const event = {
  "ce-specversion":"1.0", "ce-type":"com.vercel.schedule.v1beta", "ce-source":"fixture",
  "ce-vssscheduleid":"fixture", "ce-vssschedulename":"archive-recovery", "ce-vssnamespace":"fixture",
  "ce-vssschedulesource":"static", "ce-id":"opaque-execution", "ce-vssexpression":"*/20 * * * *",
  "ce-vssscheduledat":new Date(time - 15 * 60_000).toISOString()
};

test("recovery is a dedicated private static trigger and is inert without opt-in", async () => {
  const config = JSON.parse(readFileSync("vercel.json", "utf8"));
  assert.deepEqual(config.functions["app/api/archive-recovery/route.ts"].experimentalTriggers,
    [{ type: "schedule/v1beta" }]);
  assert.deepEqual(config.schedules["archive-recovery"], {
    schedule:event["ce-vssexpression"], timezone:"UTC", function:"api/archive-recovery"
  });
  let calls = 0;
  const deny = async () => { calls++; throw Error(); };
  for (const change of [{}, {ARCHIVE_RECOVERY:"disabled"}])
    assert.equal(await recover(new Headers(event),change,deny,deny,time),200);
  for (const change of [{VERCEL_ENV:"preview"}, {VERCEL_TARGET_ENV:"preview"}, {ARCHIVE_WORKER:"enabled"},
    {ARCHIVE_WAKE_VERIFY:"unexpected"}, {ARCHIVE_DISPATCH:"enabled"}, {ARCHIVE_SEND_KEY:"unexpected"},
    {ARCHIVE_DB_VERIFIED:""}, {ARCHIVE_WORKER_VERIFIED:""}, {ARCHIVE_WORKER_HOST:"wrong.vercel.app"},
    {ARCHIVE_RECOVERY_SCHEDULE_ID:"other"}, {ARCHIVE_DATABASE_URL:""}, {ARCHIVE_JOURNAL_PREVIEW:"1"}])
    assert.equal(await recover(new Headers(event),{...env,...change},deny,deny,time),404);
  for (const field of Object.keys(event)) {
    const headers = new Headers(event);
    headers.delete(field);
    assert.equal(await recover(headers,env,deny,deny,time),404);
  }
  for (const change of [{"ce-vssschedulesource":"dynamic"}, {"ce-vssschedulename":"studio"},
      {"ce-vssexpression":"* * * * *"}, {"ce-vssscheduledat":"bad"},
      {"ce-vssscheduledat":new Date(time - 1200000).toISOString()},
      {"ce-vssscheduledat":new Date(time + 31000).toISOString()}])
    assert.equal(await recover(new Headers({...event,...change}),env,deny,deny,time),404);
  assert.equal(calls,0);
});

test("recovery signs one empty POST, never forwards metadata or repeats an ambiguous attempt", async () => {
  const seen = new Set<string>();
  let calls = 0;
  const request: typeof fetch = async (url, init) => {
    calls++;
    assert.equal(url,"https://" + worker + "/api/wake");
    assert.equal(init?.method,"POST");
    assert.equal(init?.body,undefined);
    assert.equal(init?.redirect,"error");
    assert.equal(init?.credentials,"omit");
    const h = new Headers(init?.headers);
    assert.deepEqual([...h.keys()],["x-archive-at","x-archive-nonce","x-archive-signature"]);
    h.set("host", worker);
    h.set("x-forwarded-proto","https");
    assert.ok(authenticate(h,{ARCHIVE_WORKER_HOST:worker,
      ARCHIVE_WAKE_VERIFY:keys.publicKey.export({format:"der",type:"spki"}).toString("base64")}));
    return new Response(null,{status:calls === 1 ? 204 : 503});
  };
  const invoke = (id:string) => recover(new Headers({...event,"ce-id":id}),env,async (run,day)=>{
    assert.equal(run.key.length,32);
    assert.equal(run.limit,1);
    assert.equal(day.limit,76);
    assert.notDeepEqual(run.key,day.key);
    const key=run.key.toString("hex");
    if (seen.has(key)) throw new Limited();
    seen.add(key);
  },request,time);
  assert.deepEqual(await Promise.all([invoke("one"),invoke("one")]),[200,200]);
  assert.equal(await invoke("two"),503);
  assert.equal(await invoke("two"),200);
  assert.equal(calls,2);
});

const schedule = "sch_01ABCDEFGHJKMNPQRSTVWXYZ12";
const probeEvent = {...event,"ce-vssscheduleid":schedule,"ce-source":"/schedule/default/archive-recovery",
  "ce-vssnamespace":"default"};
const probe = {...env, VERCEL_GIT_COMMIT_REF:"main", VERCEL_GIT_REPO_OWNER:"zhrfaris",
  VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio", ARCHIVE_RECOVERY:undefined, ARCHIVE_WORKER_VERIFIED:undefined,
  ARCHIVE_RECOVERY_PROBE:"enabled", ARCHIVE_RECOVERY_SCHEDULE_ID:schedule,
  ARCHIVE_RECOVERY_PROBE_UNTIL:new Date(time+3600000).toISOString()};

test("private probe discovery logs only the schedule ID and cannot open a connection",async t=>{
  const log=t.mock.method(console,"warn",()=>{});
  const deny=t.mock.fn(async()=>{throw Error();});
  const discover={...probe,ARCHIVE_RECOVERY_SCHEDULE_ID:undefined,ARCHIVE_WAKE_SIGN:undefined};
  for (const id of [schedule,schedule.slice(4)]) {
    const h=new Headers({...probeEvent,"ce-vssscheduleid":id});
    assert.equal(await recover(h,discover,deny,deny,time),200);
    assert.deepEqual(log.mock.calls.at(-1)?.arguments,["[archive-probe] schedule",id]);
  }
  const invalid=new Headers({...probeEvent,"ce-vssscheduleid":"do-not-log@example.invalid"});
  assert.equal(await recover(invalid,discover,deny,deny,time),404);
  assert.deepEqual(log.mock.calls.at(-1)?.arguments,["[archive-probe] unexpected-id"]);
  for(const change of [{VERCEL_ENV:"preview"},{VERCEL_GIT_COMMIT_REF:"other"},{ARCHIVE_ACCEPT:"enabled"},
    {ARCHIVE_DISPATCH:"enabled"},{ARCHIVE_RECOVERY:"enabled"},{ARCHIVE_WORKER_VERIFIED:"yes"},
    {ARCHIVE_RECOVERY_VERIFIED:"yes"},{ARCHIVE_WORKER_HOST:"wrong.vercel.app"},{ARCHIVE_READ:""},
    {ARCHIVE_DB_VERIFIED:""},{ARCHIVE_RECOVERY_SCHEDULE_ID:schedule.slice(4)}])
    assert.equal(await recover(new Headers(probeEvent),{...probe,...change},deny,deny,time),404);
  for (const until of [undefined,"bad",new Date(time).toISOString(),new Date(time+3600001).toISOString()])
    assert.equal(await recover(new Headers(probeEvent),{...probe,ARCHIVE_RECOVERY_PROBE_UNTIL:until},deny,deny,time),200);
  for (const k of Object.keys(probeEvent)) {
    const h=new Headers(probeEvent);h.delete(k);
    assert.equal(await recover(h,probe,deny,deny,time),404);
  }
  assert.equal(deny.mock.callCount(),0);
  assert.equal(log.mock.callCount(),3);
});

test("one committed, separately signed probe even on concurrent events or uncertain status",async t=>{
  const log=t.mock.method(console,"warn",()=>{});
  const verifier={ARCHIVE_WORKER_HOST:worker,
    ARCHIVE_WAKE_VERIFY:keys.publicKey.export({format:"der",type:"spki"}).toString("base64")};
  for (const status of [204,503]) {
    let claimed="",attempts=0;
    const request:typeof fetch=async(url,init)=>{
      attempts++;
      assert.equal(url,"https://"+worker+"/api/wake");
      assert.equal(init?.body,undefined);
      const h=new Headers(init?.headers);
      h.set("host",worker);h.set("x-forwarded-proto","https");
      assert.equal(authenticate(h,verifier)?.probe,true);
      assert.equal(authenticate(h,{...verifier,ARCHIVE_DISPATCH:"enabled"}),undefined);
      h.delete("x-archive-probe");
      assert.equal(authenticate(h,verifier),undefined);
      return new Response(null,{status});
    };
    const tick=(n:number)=>recover(new Headers({...probeEvent,"ce-id":"private-"+n}),probe,
      async(run,day,lock)=>{
        assert.equal(run.limit,1);assert.equal(day.limit,76);
        assert.equal(lock.limit,1);assert.equal(lock.seconds,86400);
        if (claimed) {assert.equal(claimed,lock.key.toString("hex"));throw new Limited();}
        claimed=lock.key.toString("hex");
      },request,time);
    assert.deepEqual(await Promise.all([tick(1),tick(2),tick(1)]),[status===204?200:503,200,200]);
    assert.equal(attempts,1);
  }
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[
    ["[archive-probe] worker-204"],["[archive-probe] unconfirmed"]]);
});

test("simulator opt-in is time-bound on both deployments and ambiguous attempts only allow checks",async t=>{
  const log=t.mock.method(console,"warn",()=>{});
  const time=Date.parse("2026-12-30T14:00:00.000Z");
  t.mock.method(Date,"now",()=>time);
  const until=new Date(time+3000000).toISOString();
  const event={...probeEvent,"ce-vssscheduledat":new Date(time).toISOString()};
  const web={...probe,ARCHIVE_RECOVERY_PROBE:undefined,ARCHIVE_RECOVERY_PROBE_UNTIL:undefined,
    ARCHIVE_RECOVERY_VERIFIED:"yes",ARCHIVE_WORKER_VERIFIED:"yes",
    ARCHIVE_RESEND_SIMULATORS_UNTIL:until,ARCHIVE_FEEDBACK:"enabled",
    ARCHIVE_WEBHOOK_KEY:"whsec_"+randomBytes(32).toString("base64")};
  const verifier={ARCHIVE_CARD_KEY:web.ARCHIVE_CARD_KEY,ARCHIVE_WORKER_HOST:worker,ARCHIVE_RESEND_SIMULATORS_UNTIL:until,
    ARCHIVE_WAKE_VERIFY:keys.publicKey.export({format:"der",type:"spki"}).toString("base64")};
  const deny=t.mock.fn(async()=>{throw Error();});
  for(const change of [{ARCHIVE_ACCEPT:"enabled"},{ARCHIVE_DISPATCH:"enabled"},{ARCHIVE_RECOVERY:"enabled"},
      {ARCHIVE_RECOVERY_VERIFIED:undefined},{ARCHIVE_INSPECT_UNTIL:"expired"},{ARCHIVE_RECOVERY_PROBE_UNTIL:"expired"},
      {ARCHIVE_RECOVERY_PROBE:"enabled"},{ARCHIVE_WORKER_VERIFIED:""},{ARCHIVE_FEEDBACK:""},
      {ARCHIVE_RECOVERY_SCHEDULE_ID:"wrong"},{VERCEL_ENV:"preview"},{VERCEL_GIT_COMMIT_REF:"wrong"}])
    assert.equal(await recover(new Headers(event),{...web,...change},deny,deny,time),404);
  for(const expiry of ["bad",new Date(time).toISOString(),new Date(time+3600001).toISOString()])
    assert.equal(await recover(new Headers(event),{...web,ARCHIVE_RESEND_SIMULATORS_UNTIL:expiry},deny,deny,time),200);
  assert.equal(await recover(new Headers({...event,"ce-vssscheduledat":new Date(time-60000).toISOString()}),web,deny,deny,time),200);
  assert.equal(deny.mock.callCount(),0);
  assert.equal(simulatorWindow(web,time+600000,true),false);
  assert.equal(simulatorWindow(web,time+600000),false);
  const late={...web,ARCHIVE_RESEND_SIMULATORS_UNTIL:new Date(time+600000).toISOString()};
  const checks:string[]=[];
  assert.equal(await recover(new Headers(event),late,async(_,budget)=>{assert.ok(budget);},async(_,init)=>{
    checks.push(new Headers(init?.headers).get("x-archive-probe")!);
    return new Response(null,{status:204});
  },time),200);
  assert.deepEqual(checks,["check"]);
  let claimed=false;
  const modes:string[]=[];
  const tick=(n:number)=>recover(new Headers({...event,"ce-id":"no-log-"+n}),web,
    async(q,budget,cap)=>{
      if(budget){assert.equal(cap.limit,4);return;}
      assert.equal(q.limit,1);assert.equal(q.seconds,86400);
      if(claimed) throw new Limited();
      claimed=true;
    },async(url,init)=>{
      assert.equal(url,"https://"+worker+"/api/wake");
      const h=new Headers(init?.headers);
      h.set("host",worker);h.set("x-forwarded-proto","https");
      const mode=h.get("x-archive-probe")!;
      assert.equal(authenticate(h,verifier)?.probe,mode);
      modes.push(mode);
      for(const change of [{ARCHIVE_RESEND_SIMULATORS_UNTIL:""},{ARCHIVE_DISPATCH:"enabled"},
          {ARCHIVE_INSPECT_UNTIL:until},{ARCHIVE_CARD_KEY:randomBytes(32).toString("base64url")},
          {ARCHIVE_RESEND_SIMULATORS_UNTIL:new Date(time+2800000).toISOString()}])
        assert.equal(authenticate(h,{...verifier,...change}),undefined);
      h.set("x-archive-probe",mode==="simulate"?"check":"simulate");
      assert.equal(authenticate(h,verifier),undefined);
      if(mode==="simulate") throw Error("no-log");
      return new Response(null,{status:204});
    },time);
  assert.deepEqual(await Promise.all([tick(1),tick(2)]),[503,200]);
  assert.deepEqual(modes,["simulate","check"]);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[["[archive-sim] unconfirmed"]]);
});

test("only the intended simulator tick can send, with separate nominal and Hobby arrival windows",async t=>{
  const minute=60_000, start=Date.parse("2026-12-30T14:00:00.000Z");
  let now=start;
  t.mock.method(Date,"now",()=>now);
  const iso=(at:number)=>new Date(at).toISOString();
  for(const end of [50,55]){
    const until=iso(start+end*minute);
    const web={...probe,ARCHIVE_RECOVERY_PROBE:undefined,ARCHIVE_RECOVERY_PROBE_UNTIL:undefined,
      ARCHIVE_WORKER_VERIFIED:"yes",ARCHIVE_RECOVERY_VERIFIED:"yes",ARCHIVE_FEEDBACK:"enabled",
      ARCHIVE_WEBHOOK_KEY:"whsec_"+randomBytes(32).toString("base64"),ARCHIVE_RESEND_SIMULATORS_UNTIL:until};
    const verifier={ARCHIVE_WORKER_HOST:worker,ARCHIVE_CARD_KEY:web.ARCHIVE_CARD_KEY,
      ARCHIVE_WAKE_VERIFY:keys.publicKey.export({format:"der",type:"spki"}).toString("base64"),
      ARCHIVE_RESEND_SIMULATORS_UNTIL:until};
    const offset=(end-50)*minute;
    // Each case uses an independent claim store. A rejected event must not debit any budget.
    const run=async(tick:number,delay:number,expected?:string)=>{
      now=tick+delay;
      const h=new Headers({...probeEvent,"ce-vssscheduledat":iso(tick)});
      const calls:string[]=[];
      let claims=0;
      const status=await recover(h,web,async()=>{claims++;},async(_,init)=>{
        const headers=new Headers(init?.headers);
        headers.set("host",worker);headers.set("x-forwarded-proto","https");
        calls.push(String(authenticate(headers,verifier)?.probe));
        assert.equal(authenticate(headers,verifier,tick+offset+10*minute),undefined);
        return new Response(null,{status:204});
      });
      assert.equal(status,200);
      assert.deepEqual(calls,expected?[expected]:[]);
      assert.equal(claims,expected==="simulate"?2:expected?1:0);
    };
    for(const slot of [0,20,40]){
      const tick=start+slot*minute, mode=slot===0?"simulate":"check";
      await run(tick,offset-1);
      await run(tick,offset,mode);
      await run(tick,853000,end===55?mode:undefined);
      await run(tick,offset+10*minute-1,mode);
      await run(tick,offset+10*minute);
      await run(tick,15*minute+1);
      await run(tick+1,offset);
    }
    await run(start-20*minute,853000);
    await run(start+60*minute,offset);
    if(end===55) await run(start,0);
  }
});

test("Hobby delay: a lost response and duplicate events cannot claim a second send",async t=>{
  const start=Date.parse("2026-12-30T14:40:00.000Z");
  let now=start+853000;
  t.mock.method(Date,"now",()=>now);
  t.mock.method(console,"warn",()=>{});
  const web={...probe,ARCHIVE_RECOVERY_PROBE:undefined,ARCHIVE_RECOVERY_PROBE_UNTIL:undefined,
    ARCHIVE_WORKER_VERIFIED:"yes",ARCHIVE_RECOVERY_VERIFIED:"yes",ARCHIVE_FEEDBACK:"enabled",
    ARCHIVE_WEBHOOK_KEY:"whsec_"+randomBytes(32).toString("base64"),
    ARCHIVE_RESEND_SIMULATORS_UNTIL:new Date(start+55*60_000).toISOString()};
  const seen=new Set<string>(), modes:string[]=[];
  const tick=(id:string,at:number)=>recover(new Headers({...probeEvent,
    "ce-id":id,"ce-vssscheduledat":new Date(at).toISOString()}),web,async(run,budget)=>{
    const k=run.key.toString("hex");
    assert.equal(run.seconds,86400);
    if(!budget) assert.equal(run.limit,1);
    if(seen.has(k)) throw new Limited();
    seen.add(k);
  },async(_,init)=>{
    const mode=new Headers(init?.headers).get("x-archive-probe")!;
    modes.push(mode);
    if(mode==="simulate") throw Error("synthetic timeout");
    return new Response(null,{status:204});
  });
  assert.deepEqual(await Promise.all([tick("a",start),tick("a",start)]),[503,200]);
  assert.equal(await tick("b",start),200);
  now+=20*60_000;
  assert.equal(await tick("c",start+20*60_000),200);
  assert.deepEqual(modes,["simulate","check","check"]);
});
