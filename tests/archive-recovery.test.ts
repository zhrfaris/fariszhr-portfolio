import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { recover } from "../lib/archive/release/recovery";
import { authenticate, inspection, signer } from "../lib/archive/release/wake";
import { Limited } from "../lib/archive/postcards/domain";
import { handleWake } from "../scripts/archive-release/worker";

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

test("short read-only inspection cannot debit, call the normal handler, or turn into a wake",async t=>{
  const now=Date.now(), until=new Date(now+300000).toISOString();
  const web={...probe,ARCHIVE_RECOVERY_PROBE:undefined,ARCHIVE_RECOVERY_PROBE_UNTIL:undefined,
    ARCHIVE_INSPECT_UNTIL:until};
  const target={VERCEL:"1",VERCEL_ENV:"production",ARCHIVE_WORKER:"enabled",ARCHIVE_WORKER_HOST:worker,
    ARCHIVE_DB_VERIFIED:"yes",ARCHIVE_INSPECT_UNTIL:until,
    ARCHIVE_WAKE_VERIFY:keys.publicKey.export({format:"der",type:"spki"}).toString("base64")};
  const log=t.mock.method(console,"warn",()=>{});
  const deny=t.mock.fn(async()=>{throw Error("private");});
  const event=new Headers({...probeEvent,"ce-vssscheduledat":new Date(now).toISOString()});
  for(const change of [{ARCHIVE_RECOVERY_PROBE:"enabled"},{ARCHIVE_RECOVERY_PROBE_UNTIL:"stale"},
    {ARCHIVE_RECOVERY:"enabled"},{ARCHIVE_ACCEPT:"enabled"},{ARCHIVE_DISPATCH:"enabled"},{ARCHIVE_SEND_KEY:"private"},
    {VERCEL_ENV:"preview"},{ARCHIVE_RECOVERY_SCHEDULE_ID:undefined},{ARCHIVE_RECOVERY_SCHEDULE_ID:"other"}])
    assert.equal(await recover(event,{...web,...change},deny,deny,now),404);
  for(const deadline of ["bad",new Date(now).toISOString(),new Date(now+600001).toISOString()])
    assert.equal(await recover(event,{...web,ARCHIVE_INSPECT_UNTIL:deadline},deny,deny,now),200);
  assert.equal(await recover(new Headers(probeEvent),web,deny,deny,now),200);
  let h=new Headers(), calls=0;
  const send:typeof fetch=async(_,init)=>{
    calls++;h=new Headers(init?.headers);h.set("host",worker);h.set("x-forwarded-proto","https");
    return new Response(null,{status:404});
  };
  await Promise.all(Array.from({length:8},()=>recover(event,web,deny,send,now)));
  assert.equal(calls,1);
  assert.deepEqual(log.mock.calls.map(c=>c.arguments),[["[archive-inspect]","http-404"]]);
  assert.ok(inspection(h,target));
  assert.equal(inspection(h,target,now+31000),undefined);
  assert.equal(inspection(h,{...target,ARCHIVE_INSPECT_UNTIL:new Date(now+300001).toISOString()}),undefined);
  const normal={...target,ARCHIVE_INSPECT_UNTIL:undefined};
  for(const marker of [undefined,"1","inspect"]) {
    const copy=new Headers(h);
    if(marker) copy.set("x-archive-probe",marker); else copy.delete("x-archive-probe");
    assert.equal(authenticate(copy,normal),undefined);
    assert.equal(await handleWake("POST","/api/wake",copy,normal,deny),404);
  }
  for(const mode of [true,false]) await signer(env,mode)(async(_,init)=>{
    const copy=new Headers(init?.headers);copy.set("x-archive-probe","inspect");
    assert.equal(inspection(copy,target),undefined);
    return new Response(null,{status:204});
  });
  const invalid=new Headers(h);invalid.set("x-archive-signature","A".repeat(86));
  assert.equal(await handleWake("POST","/api/wake",invalid,target,deny),404);
  assert.equal(log.mock.callCount(),1);
  const credential=t.mock.fn(():string=>{throw Error("inspection must not read the delivery credential");});
  const provisioned=(flags:Record<string,string>={})=>
    Object.defineProperty({...target,...flags},"ARCHIVE_SEND_KEY",{get:credential,enumerable:true});
  const network=t.mock.method(globalThis,"fetch",async()=>{throw Error("unexpected network");});
  for(const [key,value,reason] of [["host","private.invalid","host"],["x-forwarded-proto","http","proto"],
    ["content-encoding","private","encoding"],["transfer-encoding","private","transfer"],["content-length","1","length"]]) {
    const copy=new Headers(h);copy.set(key,value);
    assert.equal(await handleWake("POST","/api/wake",copy,provisioned(),deny),404);
    assert.deepEqual(log.mock.calls.at(-1)?.arguments,["[archive-inspect]",reason]);
  }
  for(const flag of ["ARCHIVE_DISPATCH","ARCHIVE_ACCEPT","ARCHIVE_WEBHOOK_KEY","ARCHIVE_WAKE_SIGN","ARCHIVE_PUBLIC_SHA256"]) {
    assert.equal(await handleWake("POST","/api/wake",h,provisioned({[flag]:"private"}),deny),404);
    assert.deepEqual(log.mock.calls.at(-1)?.arguments,["[archive-inspect]","mixed"]);
  }
  assert.equal(credential.mock.callCount(),0);
  assert.equal(network.mock.callCount(),0);
  assert.equal(deny.mock.callCount(),0);
});
