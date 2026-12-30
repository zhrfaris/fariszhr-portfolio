import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { approved, exactTarget } from "../scripts/archive-preview/target";
import { fetchObject, inventory, stage, type ObjectSpec } from "../scripts/archive-preview/prefetch";

const now=Date.now();
const sha="d".repeat(40);
const host="isolated-qa.vercel.app";
const env:NodeJS.ProcessEnv={
  NODE_ENV:"test",VERCEL:"1",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",
  VERCEL_URL:host,VERCEL_PROJECT_ID:"prj_dpi8T6ENBVqtXMtEDGHqr1glMyn4",
  VERCEL_GIT_COMMIT_REF:"preview/sticky-notes-qa",VERCEL_GIT_REPO_OWNER:"zhrfaris",
  VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio",VERCEL_GIT_COMMIT_SHA:sha,
  ARCHIVE_PREVIEW_SHA:sha,ARCHIVE_PRIVATE_QA:"hosted",
  ARCHIVE_REVIEW_PASSWORD:randomBytes(32).toString("base64url"),
  ARCHIVE_REVIEW_START_MS:String(now-1000),ARCHIVE_REVIEW_END_MS:String(now+600000),
};

test("only the selected deployment, commit, origin and bounded window may read",()=>{
  assert.equal(approved(env),true);
  assert.equal(approved(env,now-1001),false);
  assert.equal(approved(env,now+600000),false);
  const save=process.env;
  try {
    process.env={...env};
    const h={host,"x-forwarded-proto":"https"};
    assert.equal(exactTarget(new Headers(h)),true);
    for(const [key,value] of Object.entries({host:"branch-alias.vercel.app","x-forwarded-host":"other.invalid",
      forwarded:"host=alt","x-forwarded-proto":"http",origin:"https://elsewhere.invalid","sec-fetch-site":"cross-site"}))
      assert.equal(exactTarget(new Headers({...h,[key]:value})),false);
  } finally { process.env=save; }
});

test("wrong scope, missing catalogs and foreign services fail before any provider request",async()=>{
  let calls=0;
  const deny=async()=>{calls++;throw Error("Unexpected read");};
  for(const [k,v] of Object.entries({
    ARCHIVE_REVIEW_END_MS:String(now+1800000),ARCHIVE_REVIEW_START_MS:"",ARCHIVE_REVIEW_PASSWORD:"",
    ARCHIVE_PRIVATE_QA:"loopback-only",ARCHIVE_PREVIEW_SHA:"a".repeat(40),
    VERCEL:"0",VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",VERCEL_URL:"www.farisazhar.com",
    VERCEL_PROJECT_ID:"other",VERCEL_GIT_REPO_OWNER:"other",VERCEL_GIT_REPO_SLUG:"other",
    VERCEL_GIT_COMMIT_REF:"main",NOTES_INGRESS:"enabled",NOTES_STORAGE_MODE:"neon",
    ARCHIVE_DELIVERY:"resend-test",ARCHIVE_PREVIEW_DATABASE_URL:"disabled",
    ARCHIVE_PROTECTION_READ_TOKEN:"disabled",ARCHIVE_DERIVATIVES:"/tmp"
  })){
    const invalid={...env,[k]:v};
    assert.equal(approved(invalid),false,k);
    await assert.rejects(stage(invalid,deny));
  }
  assert.throws(()=>inventory({...env,ARCHIVE_PHOTOS_GZIP_B64:"tampered"}));
  await assert.rejects(stage(env,deny));
  assert.equal(calls,0);
});

test("raw and image readers verify bytes, redirects, length and hash before returning",async()=>{
  const bytes=Buffer.from("{}"),secret=randomBytes(32).toString("hex");
  const file:ObjectSpec={name:"fixture.json",source:"archive/support/editorial/fixture.json",format:"json",
    resource:"raw",bytes:2,version:1,sha256:createHash("sha256").update(bytes).digest("hex")};
  const headers={"content-length":"2"};
  assert.deepEqual(await fetchObject(file,"demo",secret,async(url,options)=>{
    assert.ok(String(url).endsWith("/v1/"+file.source));
    assert.equal(options?.redirect,"error");
    assert.equal(options?.credentials,"omit");
    assert.equal(options?.cache,"no-store");
    return new Response(bytes,{headers});
  }),bytes);
  for(const response of [new Response("x",{headers}),new Response("[]",{headers}),
    new Response("{}x",{headers}),new Response(bytes),new Response(null,{status:302})])
    await assert.rejects(fetchObject(file,"demo",secret,async()=>response));
  await assert.rejects(fetchObject({...file,resource:"image",format:"png"},"demo",secret,async()=>new Response(bytes,{headers})));
});
