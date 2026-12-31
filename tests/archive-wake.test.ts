import { mailPhoto } from "../scripts/archive-release/mail-photo";
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { invitation } from "../lib/archive/postcards/domain";
import { origin, live, recipient, type Settings } from "../lib/archive/release/policy";
import { availability } from "../lib/archive/release/intake";
import { signer } from "../lib/archive/release/wake";
import { handleWake } from "../scripts/archive-release/worker";

const pair=generateKeyPairSync("ed25519");
const platform={VERCEL:"1",VERCEL_ENV:"production",ARCHIVE_WORKER_HOST:"unit-fixture.vercel.app",ARCHIVE_DB_VERIFIED:"yes"};
const web:Settings={...platform,ARCHIVE_WAKE_SIGN:pair.privateKey.export({type:"pkcs8",format:"der"}).toString("base64"),
  ARCHIVE_DATABASE_URL:"postgresql://archive_api:fixture@db.invalid/neondb?sslmode=verify-full",
  ARCHIVE_DATABASE_HOST:"db.invalid",ARCHIVE_CARD_KEY:randomBytes(32).toString("base64url"),
  ARCHIVE_PUBLIC:"enabled",ARCHIVE_PUBLIC_SHA256:"0".repeat(64),ARCHIVE_READ:"enabled",ARCHIVE_ACCEPT:"enabled",
  ARCHIVE_FEEDBACK:"enabled",ARCHIVE_WEBHOOK_KEY:"whsec_"+randomBytes(32).toString("base64"),
  ARCHIVE_ABUSE_GUARD:"verified",ARCHIVE_WORKER_VERIFIED:"yes",ARCHIVE_RECOVERY_VERIFIED:"yes"};
const worker={...platform,ARCHIVE_WORKER:"enabled",
  ARCHIVE_WAKE_VERIFY:pair.publicKey.export({type:"spki",format:"der"}).toString("base64")};

test("exact www origin and fragment-only invitation",()=>{
  assert.equal(origin,"https://www.farisazhar.com");
  const h=new Headers({host:"www.farisazhar.com","x-forwarded-proto":"https"});
  assert.ok(live(h,web));
  for (const host of ["farisazhar.com","www.farisazhar.com:443","www.farisazhar.com.invalid","preview.vercel.app"]) {
    h.set("host",host);assert.equal(live(h,web),false);
  }
  h.set("host","www.farisazhar.com");
  for (const e of [worker,{...web,VERCEL_ENV:"preview"},{...web,ARCHIVE_PRIVATE_QA:"1"},{...web,ARCHIVE_SEND_KEY:"x"}])
    assert.equal(live(h,e),false);
  h.set("x-forwarded-proto","http");
  assert.equal(live(h,web),false);
  const token="A".repeat(43);
  const mail=invitation(recipient,token,"qa@example.invalid","Someone",new Date(),mailPhoto("001"));
  for (const body of [mail.html,mail.text]) assert.ok(body.includes("https://www.farisazhar.com/archive/recipient#"+token));
});

test("journal alone, missing dependencies and disabled intake fail closed",()=>{
  assert.equal(availability(web).send,true);
  for (const name of Object.keys(web).filter(n=>n.startsWith("ARCHIVE_"))) {
    assert.equal(availability({...web,[name]:undefined}).send,false,name);
  }
  assert.equal(availability({...web,ARCHIVE_WORKER_HOST:"untrusted.invalid"}).send,false);
  assert.equal(availability({...web,ARCHIVE_ACCEPT:"off"}).read,true);
  assert.ok(availability({...web,ARCHIVE_PUBLIC:"off"}).webhook);
});

test("bodyless bounded wake verifies the target, time and signature before any database access",async()=>{
  const seen=new Set<string>();
  const processOnce=async({nonce}:{nonce:string})=>{
    if (seen.has(nonce)) return false;
    seen.add(nonce);
    return true;
  };
  await signer(web)(async(url,init)=>{
    assert.equal(url,"https://unit-fixture.vercel.app/api/wake");
    assert.equal(init?.method,"POST");
    assert.equal(init.body,undefined);
    assert.equal(init.redirect,"error");
    assert.equal(init.credentials,"omit");
    const h=new Headers(init.headers);
    assert.deepEqual([...h.keys()].sort(),["x-archive-at","x-archive-nonce","x-archive-signature"]);
    h.set("host",platform.ARCHIVE_WORKER_HOST);h.set("x-forwarded-proto","https");
    const invoke=(headers=h,method="POST",path="/api/wake",e:Settings=worker)=>handleWake(method,path,headers,e,processOnce);
    assert.equal(await invoke(h,"GET"),404);
    assert.equal(await invoke(h,"POST","/api/wake?id=1"),404);
    assert.equal(await invoke(h,"POST","/api/wake",web),404);
    assert.equal(await invoke(h,"POST","/api/wake",{...worker,ARCHIVE_WAKE_SIGN:"x"}),404);
    for (const [k,v] of [["host","alias.vercel.app"],["content-length","1"],["transfer-encoding","chunked"],
      ["x-archive-at",String(Date.now()-61000)],["x-archive-signature","A".repeat(86)],["x-archive-nonce",""]]) {
      const changed=new Headers(h); changed.set(k,v);
      assert.equal(await invoke(changed),404);
    }
    assert.equal(seen.size,0);
    assert.equal(await invoke(),204);
    assert.equal(await invoke(),404);
    assert.equal(seen.size,1);
    return new Response(null,{status:204});
  });
  await assert.rejects(signer(web)(async()=>new Response(null,{status:302})));
});
