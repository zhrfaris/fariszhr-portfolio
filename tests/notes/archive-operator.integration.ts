import { test } from "node:test";
import assert from "node:assert/strict";
import { classify } from "../../scripts/archive-preview/one/dispatch";
import { owner, pins } from "../../scripts/archive-preview/one/pins";
import { operate } from "../../scripts/archive-preview/one/operator";
import { read } from "../../scripts/archive-preview/one/reader";
import { preview } from "../combined-fixture";

test("delivery accepts only a definitive provider receipt and never redirects",()=>{
  const receipt=JSON.stringify({id:"12345678-1234-4000-8000-123456789abc"});
  assert.equal(classify(200,receipt),"accepted");
  for(const code of [302,307,408,409,425,429,500,503]) assert.equal(classify(code,receipt),"unknown");
  for(const code of [400,401,403,422]) assert.equal(classify(code,receipt),"rejected");
  for(const body of ["","{}","null","oops",'{"id":"ambiguous"}']) assert.equal(classify(200,body),"unknown");
});

test("ordinary mock, unapproved recipients and non-operator requests cannot dispatch",async t=>{
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env={...saved,...preview()};
  assert.throws(()=>pins());
  for(const value of ["","qa@example.invalid","other@example.org"]) assert.throws(()=>owner(value));
  for(const method of ["GET","HEAD","POST","OPTIONS"]) {
    const req=new Request("https://example.invalid/archive-preview/operator",{method});
    for(const handler of [operate,read]){
      const res=await handler(req);
      assert.equal(res.status,404);
      assert.equal(res.headers.get("cache-control"),"private, no-store");
      assert.equal(await res.text(),"");
    }
  }
});

test("operator mode blocks direct Notes entry points even with an authentic review session",async t=>{
  const {notesMode,sharedMode}=await import("../../lib/sticky-notes/mode");
  const {notesRepository,connectionOptions}=await import("../../lib/sticky-notes/connection");
  const {memoryRepository}=await import("../../lib/sticky-notes/memory");
  const {postgresRepository}=await import("../../lib/sticky-notes/postgres");
  const {senderCookie}=await import("../../lib/sticky-notes/sender");
  const {connection,openSandbox}=await import("../../scripts/archive-preview/db/sandbox");
  const {GET,HEAD,POST}=await import("../../app/api/notes/route");
  const {randomBytes,createHmac}=await import("node:crypto");
  const {reviewPins,signingInput,cookie}=await import("../../scripts/archive-preview/review-session");
  const {allowed}=await import("../../scripts/archive-preview/control");
  const cached=memoryRepository();
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  const time=Date.parse("2026-12-30T09:00:00Z");
  t.mock.method(Date,"now",()=>time);
  const host="fariszhr-portfolio-abcdef123-faris-azhar-s-projects.vercel.app";
  const origin="https://"+host;
  const env={...preview(),VERCEL_URL:host,ARCHIVE_REVIEW_START_MS:String(time-1000),
    ARCHIVE_REVIEW_END_MS:String(time+900000),NOTES_PREVIEW_SHA:"e".repeat(40),
    ORIGIN_QA_MODE:"operator-v1", ARCHIVE_OWNER:"fixture@example.invalid", ARCHIVE_DELIVERY:"one-shot",
    ARCHIVE_PROTECTION:"sso-only", ARCHIVE_PROVIDER_SCOPE:"sending-only-no-tracking",ARCHIVE_KEY_PIN:"a".repeat(64),
    ARCHIVE_OPERATOR_PUBLIC:randomBytes(32).toString("base64url"),ARCHIVE_RESEND_FROM:"fixture@postcards.farisazhar.com",
    ARCHIVE_ONE_SHOT_RESEND_KEY:"re_test_"+randomBytes(20).toString("hex")};
  process.env={...saved,...env};
  delete process.env.NOTES_TEST_PG_BIN;
  const end=time/1000+500,nonce=randomBytes(16).toString("hex");
  const tag=createHmac("sha256",env.ARCHIVE_REVIEW_PASSWORD).update(signingInput(reviewPins(),end,nonce)).digest("hex");
  const headers={host,origin,cookie:cookie+"="+end+"."+nonce+"."+tag,"x-forwarded-proto":"https",
    "x-forwarded-for":"192.0.2.3","x-vercel-forwarded-for":"192.0.2.3","x-notes-session":"1","content-type":"application/json"};
  assert.ok(allowed(new Headers(headers)));
  assert.equal(connection("archive_qa").username,"archive_qa");
  assert.equal(notesMode(),"disabled");
  for(const mode of ["memory","postgres-local","sandbox","neon"] as const) {
    assert.equal(sharedMode(mode),null);
    assert.throws(()=>notesRepository(mode));
  }
  assert.throws(()=>connection("sticky_notes_qa"));
  assert.throws(()=>openSandbox("sticky_notes_qa"));
  assert.throws(()=>connectionOptions("postgres-local",{NOTES_POSTGRES_SOCKET:"/tmp"}));
  assert.throws(()=>connectionOptions("neon",env));
  assert.throws(()=>memoryRepository());
  assert.throws(()=>postgresRepository(null as never),/Notes disabled/);
  await assert.rejects(cached.visible(),/Notes disabled/);
  for(const [method,handler] of [["GET",GET],["HEAD",HEAD],["POST",POST]] as const) {
    const r=new Request(origin+"/api/notes",{method,headers,body:method==="POST"?'{"message":"QA"}':undefined});
    assert.throws(()=>senderCookie(r));
    const response=await handler(r);
    assert.equal(response.status,404);
    assert.equal(response.headers.has("set-cookie"),false);
  }
});
