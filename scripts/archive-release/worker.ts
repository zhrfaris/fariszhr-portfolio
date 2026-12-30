import type { IncomingMessage, ServerResponse } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { postcards } from "../../lib/archive/postcards/service";
import { protect } from "../../lib/archive/postcards/privacy";
import { budgetAvailable, connect, consumeWake, guardedStore, reserve, scoped } from "../../lib/archive/release/database";
import { production, recipient, type Settings } from "../../lib/archive/release/policy";
import { transport } from "../../lib/archive/release/transport";
import { authenticate, path, simulatorWindow, type Probe } from "../../lib/archive/release/wake";

type Signed = {nonce:string; at:number; probe?:Probe};

async function cycle(signed:Signed, env:Settings) {
  const db=connect("archive_worker");
  try { return await processWake(signed,env,scoped(db,"archive_worker"),fetch); }
  finally { db.end(); }
}

// This is internal to the worker. Only handleWake authenticates external requests.
export async function processWake(signed:Signed,env:Settings,run:ReturnType<typeof scoped>,request:typeof fetch) {
  if (typeof signed.probe === "string") {
    if (!simulatorWindow(env,Date.now(),signed.probe === "simulate") || env.ARCHIVE_DISPATCH || env.ARCHIVE_ACCEPT ||
        env.ARCHIVE_PUBLIC || env.ARCHIVE_READ || env.ARCHIVE_FEEDBACK ||
        !await run(tx=>consumeWake(tx,signed))) return false;
    await simulators(signed.probe,env,run,request);
    return true;
  }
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
  // This temporary artifact must never dispatch a queued postcard.
  if (env.ARCHIVE_DISPATCH || env.ARCHIVE_INSPECT_UNTIL) return 404;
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

// Temporary private schedule proof. Never lease a card or accept a supplied address.
async function simulators(mode:"simulate"|"check", env:Settings, run:ReturnType<typeof scoped>, request:typeof fetch) {
  const targets = [
    ["bounced@resend.dev","777c60e7-f616-4cdc-8c69-81957b393e7a"],
    ["complained@resend.dev","7d10fb34-ed8f-4580-a30b-84a8f34b9c29"]
  ] as const;
  const vault = protect(env.ARCHIVE_CARD_KEY || "");
  const tag = (to:string)=>vault.tag("suppression",to);
  const [row] = await run(tx=>tx`SELECT
    EXISTS (SELECT FROM archive.suppressed WHERE digest=${tag(targets[0][0])}) AS bounced,
    EXISTS (SELECT FROM archive.suppressed WHERE digest=${tag(targets[1][0])}) AS complained,
    EXISTS (SELECT FROM archive.attempts WHERE at_time>now()-interval '31 days') AS used`);
  if (mode === "check") {
    console.warn("[archive-sim]",row.bounced && row.complained ? "both" :
      row.bounced ? "bounce-only" : row.complained ? "complaint-only" : "pending");
    return;
  }
  const cap = Number(env.ARCHIVE_FREE_LIMIT);
  if (row.used !== false || row.bounced !== false || row.complained !== false ||
      !Number.isSafeInteger(cap) || cap < 2 || cap > 1240) throw Error("Simulator preflight failed");
  // Use the real transport, with a stricter cap of two total attempts. No retries.
  const provider = transport(env.ARCHIVE_SEND_KEY || "",env.ARCHIVE_FROM || "",
    to=>run(tx=>reserve(tx,tag(to),2)),async (url,init)=>{
      if (!simulatorWindow(env,Date.now(),true) || init?.signal?.aborted) throw Error();
      return request(url,init);
    });
  const text = "The Archive automated feedback test.";
  const signal = AbortSignal.timeout(7500);
  for (const [to,id] of targets) {
    if (to === targets[1][0]) await delay(1100);
    if (!simulatorWindow(env,Date.now(),true) || signal.aborted) throw Error("Simulator window closed");
    await provider.send(id,{to,subject:text,text,html:"<p>"+text+"</p>"},signal);
    console.warn(to === targets[0][0] ? "[archive-sim] accepted-1" : "[archive-sim] accepted-2");
  }
}
