import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { packagedTarget } from "../lib/cases/packaged-target";
import { configuredStorage } from "../lib/cases/storage";
import { redisConfig, reserveRedis } from "../lib/cases/redis-limit";
import { releaseIssues } from "../lib/cases/release";
import { execFileSync } from "node:child_process";
import { restrictedStudies } from "../content/portfolio";
const random = () => randomBytes(32).toString("hex");
const sha = () => random().slice(0,40);
const expected = sha();
function source(): NodeJS.ProcessEnv {
  return {
    NODE_ENV:"production", VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production",
    STUDIO_PROD_LIMIT_MODE:"acl-verified", VERCEL_GIT_REPO_OWNER:"zhrfaris", VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio", VERCEL_GIT_COMMIT_REF:"main",
    VERCEL_GIT_COMMIT_SHA:expected, STUDIO_APPROVED_SOURCE_SHA:expected, VERCEL_URL:"qa-fixture.vercel.app",
    CASE_STORAGE:"packaged", STUDIO_CASE_PASSWORD:random(), RATE_LIMIT_SECRET:random(), CASE_SESSION_SECRET:random(),
    STUDIO_PROD_LIMIT_REST_URL:"https://offline-fixture.upstash.io", STUDIO_PROD_LIMIT_REST_TOKEN:random(),
  };
}
test("the hosted source guard is shared by the release gate, packaged media and limiter", async t => {
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env=source();
  assert.equal(packagedTarget(),"production");
  assert.equal(redisConfig()?.scope,"production");
  // Keep the Next server-only guard intact in its own server process.
  execFileSync(process.execPath, ["--conditions=react-server", "--import", "tsx", "-e",
    "const {target}=require('./lib/sticky-notes/config.ts'); if(target()!==null)process.exit(1)"],
    {env:process.env,stdio:"pipe"});
  assert.deepEqual(releaseIssues(),[]);
  assert.equal(restrictedStudies.length,2);
  const store=configuredStorage();
  for(const study of restrictedStudies) assert.ok((await store.manifest(study)).length);
  for(const invalid of [
    {STUDIO_PROD_LIMIT_MODE:undefined},{STUDIO_PROD_LIMIT_MODE:"unverified"},
    {KV_REST_API_READ_ONLY_TOKEN:random()},{KV_URL:random()},{REDIS_URL:random()},{BLOB_READ_WRITE_TOKEN:random()},
    {VERCEL:undefined},{VERCEL_ENV:undefined},{VERCEL_ENV:"preview"},{VERCEL_TARGET_ENV:undefined},
    {VERCEL_GIT_REPO_OWNER:undefined},{VERCEL_GIT_REPO_SLUG:undefined},{VERCEL_GIT_COMMIT_REF:undefined},
    {VERCEL_GIT_COMMIT_REF:"refs/heads/main"},{VERCEL_GIT_COMMIT_SHA:undefined},{STUDIO_APPROVED_SOURCE_SHA:undefined},
    {STUDIO_APPROVED_SOURCE_SHA:sha()},{STUDIO_APPROVED_SOURCE_SHA:"a", VERCEL_GIT_COMMIT_SHA:"a"},
  ]) {
    process.env={...source(), ...invalid};
    assert.equal(packagedTarget(),undefined);
    assert.equal(redisConfig(),undefined);
    assert.throws(()=>configuredStorage());
    assert.ok(releaseIssues().length);
  }
});
test("no cross-environment credential fallback, no traffic when invalid, no retry on outage", async t => {
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  let attempts=0;
  const send: typeof fetch=async () => {attempts++;return Response.json({error:"outage"},{status:503});};
  const ip="192.0.2.77";
  for (const invalid of [
    {STUDIO_PROD_LIMIT_REST_TOKEN:undefined},{STUDIO_PROD_LIMIT_REST_URL:undefined},
    {KV_REST_API_TOKEN:random()},{STUDIO_LIMIT_REST_URL:"https://other.upstash.io"},
    {STUDIO_PROD_LIMIT_REST_URL:"http://local.invalid"},{STUDIO_PROD_LIMIT_REST_TOKEN:"short"},
    {VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview"},
  ]) {
    process.env={...source(),...invalid};
    assert.equal(redisConfig(),undefined);
    assert.ok(releaseIssues().length);
    assert.equal((await reserveRedis("demo",ip,send)).status,"unavailable");
  }
  assert.equal(attempts,0);
  process.env=source();
  assert.equal((await reserveRedis("demo",ip,send)).status,"unavailable");
  assert.equal(attempts,1);
});

test("private object is build-only, bounded, fail-closed and never follows redirects", async t => {
  const {mkdtemp,rm,readdir,symlink}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {materialize}=await import("../scripts/materialize");
  const cwd=await mkdtemp(join(tmpdir(),"origin-build-"));
  const saved=process.env;
  t.after(async ()=>{process.env=saved;await rm(cwd,{recursive:true,force:true});});
  const oidc=random();
  const ready={...source(), BLOB_STORE_ID:"store_offlinefixture", VERCEL_OIDC_TOKEN:oidc};
  let requests=0;
  let verified=0;
  const mock=(reply:()=>Response):typeof fetch=>async (url,options)=>{
    requests++;
    if (/^https:\/\/offlinefixture\.private\.blob\.vercel-storage\.com\/cases\/[a-f0-9]{64}\.bin$/.test(String(url)) &&
        options?.redirect==="error" && options.cache==="no-store" && options.signal &&
        new Headers(options.headers).get("authorization")==="Bearer "+oidc) verified++;
    return reply();
  };
  for(const changes of [
    {VERCEL_OIDC_TOKEN:undefined},{BLOB_STORE_ID:undefined},{BLOB_STORE_ID:"bad/host"},
    {VERCEL_GIT_COMMIT_REF:"not-main"},{VERCEL_TARGET_ENV:"preview"},{STUDIO_PROD_LIMIT_MODE:undefined},
  ]){
    process.env={...ready,...changes};
    await assert.rejects(materialize(mock(()=>new Response()),cwd));
  }
  assert.equal(requests,0);
  process.env={...ready,STUDIO_PROD_LIMIT_MODE:"exclusive-rotated"};
  assert.equal(packagedTarget(),"production");
  for(const reply of [
    ()=>new Response(null,{status:403}),()=>new Response(null,{status:404}),
    ()=>new Response(null,{status:302,headers:{location:"https://example.invalid/"}}),
    ()=>new Response("cut"),()=>new Response("wrong",{headers:{"content-length":"999999999"}}),
    ()=>new Response(new Uint8Array(29624692)),()=>new Response(new Uint8Array(29624691)),
    ()=>{throw Error("offline");}
  ]) {
    await assert.rejects(materialize(mock(reply),cwd));
    assert.deepEqual(await readdir(cwd),[]);
  }
  assert.equal(requests,8);
  assert.equal(verified,requests);
  await symlink(cwd,join(cwd,"private-runtime"));
  await assert.rejects(materialize(mock(()=>new Response()),cwd));
  assert.equal(requests,8);
});
