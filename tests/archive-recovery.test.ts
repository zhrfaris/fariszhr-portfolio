import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { recover } from "../lib/archive/release/recovery";
import { authenticate } from "../lib/archive/release/wake";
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
