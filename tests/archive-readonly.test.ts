import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { approved, exactTarget } from "../scripts/archive-preview/target";
import { diagnostic, fetchObject, inventory, stage, type ObjectSpec } from "../scripts/archive-preview/prefetch";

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
    assert.ok(/\/authenticated\/s--[A-Za-z0-9_-]{8}--\/v1\//.test(String(url)));
    assert.equal(options?.redirect,"error");
    assert.equal(options?.credentials,"omit");
    assert.equal(options?.cache,"no-store");
    return new Response(bytes,{headers});
  }),bytes);
  for(const response of [new Response("x",{headers}),new Response("[]",{headers}),
    new Response("{}x",{headers}),new Response(null,{status:302})])
    await assert.rejects(fetchObject(file,"demo",secret,async()=>response));
  await assert.rejects(fetchObject({...file,resource:"image",format:"png"},"demo",secret,async()=>new Response(bytes,{headers})));
});

test("staging reports only controlled categories and refuses a wrong target before fetching",async()=>{
  let requests=0;
  const deny=async()=>{requests++;throw Error("not reached");};
  const credential=randomBytes(32).toString("hex");
  const ready={...env,CLOUDINARY_API_SECRET:credential,NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME:"dvafoy3bz"};
  const cases:[Record<string,string|undefined>,string][]=[
    [{VERCEL_PROJECT_ID:undefined},"target.VERCEL_PROJECT_ID"],
    [{VERCEL_TARGET_ENV:undefined},"target.VERCEL_TARGET_ENV"],
    [{VERCEL_URL:"https://wrong.invalid"},"target.VERCEL_URL"],
    [{VERCEL_GIT_COMMIT_SHA:undefined},"target.VERCEL_GIT_COMMIT_SHA"],
    [{ARCHIVE_REVIEW_PASSWORD:""},"target.ARCHIVE_REVIEW_PASSWORD.missing"],
    [{ARCHIVE_REVIEW_PASSWORD:credential+"!"},"target.ARCHIVE_REVIEW_PASSWORD.format"],
    [{NODE_TLS_REJECT_UNAUTHORIZED:"0"},"target.tls.disabled"],
    [{NOTES_STORAGE_MODE:"neon"},"target.services.enabled"],
    [{ARCHIVE_REVIEW_END_MS:String(now-1)},"target.window.expired"],
    [{CLOUDINARY_API_SECRET:""},"CLOUDINARY_API_SECRET"],
    [{NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME:"demo"},"provider.cloud-mismatch"],
    [{NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME:undefined},"NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME"],
    [{},"ARCHIVE_PHOTOS_GZIP_B64.missing"],
    [{ARCHIVE_PHOTOS_GZIP_B64:"bad!"},"ARCHIVE_PHOTOS_GZIP_B64.base64"],
    [{ARCHIVE_PHOTOS_GZIP_B64:"YWJj"},"ARCHIVE_PHOTOS_GZIP_B64.gzip"],
  ];
  for(const [overrides,expected] of cases){
    await assert.rejects(stage({...ready,...overrides},deny),(err)=>diagnostic(err)===expected,expected);
  }
  assert.equal(diagnostic(new Error(credential)),"internal");
  assert.equal(diagnostic({message:credential}),"internal");
  assert.equal(requests,0);
});

test("chunked data must match exact pinned bytes and hash, failures never echo request details",async(t)=>{
  const secret=randomBytes(32).toString("hex");
  const file:ObjectSpec={name:"test.json",source:"archive/support/editorial/test.json",format:"json",
    resource:"raw",bytes:2,version:1,sha256:createHash("sha256").update("{}").digest("hex")};
  function stream(...chunks:string[]){
    return new Response(new ReadableStream({start(c){
      for(const chunk of chunks)c.enqueue(Buffer.from(chunk));
      c.close();
    }}));
  }
  assert.deepEqual(await fetchObject(file,"demo",secret,async()=>stream("{","}")),Buffer.from("{}"));
  const image={...file,resource:"image",format:"jpg"} as const;
  assert.deepEqual(await fetchObject(image,"demo",secret,async()=>new Response("{}",{
    headers:{"content-type":"image/jpeg"}})),Buffer.from("{}"));
  async function denied(code:string,request:typeof fetch,item=file){
    await assert.rejects(fetchObject(item,"demo",secret,request),err=>
      diagnostic(err)==="provider."+code && String(err)==="Error: Archive staging denied",code);
  }
  for(const status of [301,401,403,404,429,500])
    await denied("http."+status,async()=>new Response(secret,{status,headers:{"x-cld-error":secret}}));
  for(const [hint,tag] of [["Invalid Signature","signature"],["Asset ACL denied","acl"],
    ["Restricted media","restricted"],["Authentication failed","auth"]]){
    await denied("http.401."+tag,async()=>new Response(secret,{status:401,headers:{"x-cld-error":hint+" "+secret}}));
  }
  for(const length of ["1","3","2, 2","02",""])
    await denied("content-length",async()=>new Response("{}",{headers:{"content-length":length}}));
  await denied("body",async()=>new Response(null));
  await denied("oversize",async()=>stream("{}","x"));
  await denied("truncated",async()=>stream("{"));
  await denied("sha256",async()=>stream("[]"));
  await denied("mime",async()=>stream("{}"),image);
  await denied("mime",async()=>new Response("{}",{headers:{"content-type":"image/png"}}),image);
  await denied("stream",async()=>new Response(new ReadableStream({start(c){c.error(Error(secret));}})));
  await denied("request",async(url)=>{throw Error(String(url)+secret);});
  t.mock.method(AbortSignal,"timeout",()=>AbortSignal.abort());
  await denied("timeout",async()=>{throw Error(secret);});
});
