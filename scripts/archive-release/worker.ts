import type { IncomingMessage, ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { postcards } from "../../lib/archive/postcards/service";
import { protect } from "../../lib/archive/postcards/privacy";
import { budgetAvailable, connect, consumeWake, guardedStore, reserve, scoped } from "../../lib/archive/release/database";
import { production, recipient, type Settings } from "../../lib/archive/release/policy";
import { transport } from "../../lib/archive/release/transport";
import { authenticate, envelope, fingerprint, inspection, inspectionHost, path } from "../../lib/archive/release/wake";

type Signed = {nonce:string; at:number; probe?:boolean};

async function cycle(signed:Signed, env:Settings) {
  const db=connect("archive_worker");
  try { return await processWake(signed,env,scoped(db,"archive_worker"),fetch); }
  finally { db.end(); }
}

// This is internal to the worker. Only handleWake authenticates external requests.
export async function processWake(signed:Signed,env:Settings,run:ReturnType<typeof scoped>,request:typeof fetch) {
  // Prove the scoped worker transaction without cleanup, leasing or delivery.
  if (signed.probe) return !env.ARCHIVE_DISPATCH && run(tx=>consumeWake(tx,signed));
  if (!await run(tx=>consumeWake(tx,signed))) return false;
  const store=guardedStore(run);
  await store.cleanup();
  await run(async tx=>{
    await tx`DELETE FROM archive.attempts WHERE at_time <= now()-interval '31 days'`;
    await tx`DELETE FROM archive.wakes WHERE received < now()-interval '2 minutes'`;
  });
  if (env.ARCHIVE_FEEDBACK!=="enabled" || env.ARCHIVE_DISPATCH!=="enabled" ||
      env.ARCHIVE_READ!=="enabled" || env.ARCHIVE_PUBLIC!=="enabled") return true;
  const cap=Number(env.ARCHIVE_FREE_LIMIT);
  if (!Number.isSafeInteger(cap) || cap < 1 || cap > 1240) throw Error();
  const key=env.ARCHIVE_CARD_KEY || "";
  const vault=protect(key);
  const provider=transport(env.ARCHIVE_SEND_KEY || "", env.ARCHIVE_FROM || "",
    email=>run(tx=>reserve(tx,vault.tag("suppression",email),cap)),request);
  const service=postcards(store,key,provider,recipient,"Someone");
  // No caller-selected job. One oldest due lease per wake, with one short rate-limit retry.
  if (!await run(tx=>budgetAvailable(tx,cap))) await delay(1050);
  if (await run(tx=>budgetAvailable(tx,cap))) await service.dispatch();
  return true;
}

let inspected: string | undefined;

// No cycle, nonce INSERT, cleanup, quota, provider call or message read is reachable here.
async function inspect(method:string|undefined, url:string|undefined, h:Headers, env:Settings) {
  const signed = inspection(h,env);
  if (!signed || inspected === env.ARCHIVE_INSPECT_UNTIL) return 404;
  const reject = (reason:string) => { console.warn("[archive-inspect]",reason); return 404; };
  if (method !== "POST") return reject("method");
  if (url !== path) return reject("path");
  if (!production(env)) return reject("production");
  if (env.ARCHIVE_WORKER !== "enabled") return reject("worker");
  if (env.ARCHIVE_DB_VERIFIED !== "yes") return reject("db-flag");
  if (env.ARCHIVE_WORKER_HOST !== inspectionHost) return reject("configured-host");
  // A provisioned worker may have a delivery credential. Inspection never accesses it.
  if (env.ARCHIVE_WEBHOOK_KEY || env.ARCHIVE_ACCEPT || env.ARCHIVE_WAKE_SIGN ||
      env.ARCHIVE_PUBLIC_SHA256 || env.ARCHIVE_DISPATCH) return reject("mixed");
  const wire = envelope(h,env);
  if (wire) return reject(wire);
  inspected = env.ARCHIVE_INSPECT_UNTIL;
  let stage = "db-open";
  try {
    const db = connect("archive_worker");
    try {
      stage = "db-connect";
      const read = scoped({begin: (_, body) => db.begin("read only", async tx => {
        stage = "db-scope";
        return body(tx);
      })}, "archive_worker");
      await read(async tx => {
        stage = "db-clock";
        const [row] = await tx`SELECT current_setting('transaction_read_only')='on' AS locked,
          abs(extract(epoch FROM clock_timestamp())*1000 - ${signed.at}::bigint)<=30000 AS fresh`;
        if (row?.locked !== true || row.fresh !== true) throw Error();
        stage = "db-finish";
      });
    } finally { db.end(); }
    console.warn("[archive-inspect] scoped-read-only");
    return 200;
  } catch (error) {
    if (error instanceof Error) switch (error.message) {
      case "Archive database unavailable":
        return reject(Object.keys(process.env).some(k=>/^PG[A-Z_]+$/.test(k)) ? "pg-override" : "db-config");
      case "Unverified trust store": return reject("db-trust");
      case "Archive target unavailable": return reject("db-target");
      case "Archive database isolation failed": return reject("db-isolation");
    }
    return reject(stage);
  }
}

export async function handleWake(method:string|undefined, url:string|undefined, h:Headers,
  env:Settings, run=cycle) {
  if (env.ARCHIVE_INSPECT_UNTIL) {
    try { return await inspect(method,url,h,env); } catch { return 404; }
  }
  if (method!=="POST" || url!==path || !production(env) || env.ARCHIVE_WORKER!=="enabled" ||
      env.ARCHIVE_DB_VERIFIED!=="yes" || env.ARCHIVE_WEBHOOK_KEY || env.ARCHIVE_ACCEPT ||
      env.ARCHIVE_WAKE_SIGN || env.ARCHIVE_PUBLIC_SHA256) return 404;
  let signed;
  try { signed=authenticate(h,env); } catch { return 404; }
  if (!signed) return 404;
  try { return await run(signed,env) ? 204 : 404; } catch { return 503; }
}

export default async function worker(req:IncomingMessage,res:ServerResponse) {
  res.setHeader("Cache-Control","private, no-store");
  res.statusCode=404;
  try {
    if (req.method === "GET") {
      if (req.url === path && req.headers["x-archive-fingerprint"] === "spki-v1")
        fingerprint("worker",process.env,req.headers);
      return;
    }
    const h=new Headers();
    for (const [name,value] of Object.entries(req.headers)) {
      if (typeof value==="string") h.set(name,value);
      else if (value) throw Error();
    }
    res.statusCode=await handleWake(req.method,req.url,h,process.env);
  } catch { /* No diagnostic data in responses. */ }
  finally { res.end(); }
}
