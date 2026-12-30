import type { IncomingMessage, ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { postcards } from "../../lib/archive/postcards/service";
import { protect } from "../../lib/archive/postcards/privacy";
import { budgetAvailable, connect, consumeWake, guardedStore, reserve, scoped } from "../../lib/archive/release/database";
import { production, recipient, type Settings } from "../../lib/archive/release/policy";
import { transport } from "../../lib/archive/release/transport";
import { authenticate, path } from "../../lib/archive/release/wake";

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

export async function handleWake(method:string|undefined, url:string|undefined, h:Headers,
  env:Settings, run=cycle) {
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
    const h=new Headers();
    for (const [name,value] of Object.entries(req.headers)) {
      if (typeof value==="string") h.set(name,value);
      else if (value) throw Error();
    }
    res.statusCode=await handleWake(req.method,req.url,h,process.env);
  } catch { /* No diagnostic data in responses. */ }
  res.end();
}
