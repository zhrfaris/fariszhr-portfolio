import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { preview } from "./combined-fixture";
import { review } from "../scripts/archive-preview/one/review";
import { route } from "../scripts/archive-preview/one/policy";
import { operatorPreview, integrated } from "../scripts/archive-preview/target";

const time=Date.parse("2026-12-30T08:30:00Z");
function simulated() {
  const e:Record<string,string>={...preview()};
  for(const key of Object.keys(e)) if(key.startsWith("NOTES_")) delete e[key];
  return {...e,VERCEL_URL:"fariszhr-portfolio-abcdef123-faris-azhar-s-projects.vercel.app",
    ORIGIN_QA_MODE:"operator-v1", ARCHIVE_REVIEW_START_MS:String(time-1000),ARCHIVE_REVIEW_END_MS:String(time+600000),
    ARCHIVE_OWNER:"unapproved@example.invalid", ARCHIVE_DELIVERY:"one-shot",ARCHIVE_PROTECTION:"sso-only",
    ARCHIVE_PROVIDER_SCOPE:"sending-only-no-tracking",ARCHIVE_KEY_PIN:"a".repeat(64),
    ARCHIVE_OPERATOR_PUBLIC:randomBytes(32).toString("base64url"),
    RESEND_EMAIL_DOMAIN:"qa-mock.invalid",RESEND_API_KEY:"qa-mock-no-external-delivery",ARCHIVE_RESEND_FROM:"fixture@postcards.farisazhar.com",
    ARCHIVE_ONE_SHOT_RESEND_KEY:"re_test_"+randomBytes(20).toString("hex")};
}

test("one-shot ingress has no mock, worker, notes or sharing fallback",async t=>{
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  t.mock.method(Date,"now",()=>time);
  const valid=simulated();
  const host=valid.VERCEL_URL, origin="https://"+host;
  const probe=(path:string,headers={},method="GET")=>review(new NextRequest(origin+path,
    {method,headers:{host,"x-forwarded-proto":"https","sec-fetch-site":"same-origin",origin,...headers}}));
  process.env={...saved,...valid};
  assert.ok(operatorPreview());
  assert.ok(!integrated());
  assert.equal((await probe("/archive-review",{forwarded:"host=unexpected.invalid"}))?.status,200);
  for(const header of [{host:"alias.invalid"},{"x-forwarded-host":"alias.invalid"},{"x-forwarded-proto":"http"},
    {"sec-fetch-site":"cross-site"},{"x-vercel-protection-bypass":"1"},{origin:"https://alternate.invalid"}])
    assert.equal((await probe("/archive-review",header))?.status,404);
  for(const path of [route,route+"?x=1","/archive","/archive-preview/send","/archive-preview/worker",
    "/archive-preview/letter","/api/notes","/archive-review?bypass=1"]) {
    for(const method of ["GET","POST","HEAD"])
      assert.equal((await probe(path,{},method))?.status,404);
  }
  for(const changes of [{VERCEL_ENV:"production"},{VERCEL_TARGET_ENV:"production"},{VERCEL_PROJECT_ID:"wrong"},
    {VERCEL_GIT_COMMIT_SHA:"f".repeat(40)},{VERCEL_GIT_COMMIT_REF:"main"},{ARCHIVE_REVIEW_END_MS:String(time)},
    {ARCHIVE_REVIEW_START_MS:String(time+1)},{ARCHIVE_DELIVERY:"mock"},{ARCHIVE_PROTECTION:undefined},
    {ARCHIVE_PROVIDER_SCOPE:undefined},{VERCEL_AUTOMATION_BYPASS_SECRET:"1"},{RESEND_API_KEY:"re_ambient_unapproved_key"},{RESEND_API_KEY:undefined},{RESEND_EMAIL_DOMAIN:undefined},{RESEND_EMAIL_DOMAIN:"postcards.farisazhar.com"},{ARCHIVE_ONE_SHOT_RESEND_KEY:undefined},
    {NOTES_STORAGE_MODE:"neon"},{ARCHIVE_OPERATOR_PUBLIC:""},{ARCHIVE_RESEND_FROM:"other@example.invalid"}])
    assert.ok(!operatorPreview({...valid,...changes}));
  process.env={...saved,...preview()};
  assert.equal((await probe("/archive-review"))?.status,404);
});

test("only the previous sandbox Notes settings can coexist with the operator",t=>{
  t.mock.method(Date,"now",()=>time);
  const prior=preview();
  const e={...prior,...simulated(),NOTES_PREVIEW_SHA:"e".repeat(40)};
  assert.ok(operatorPreview(e));
  assert.ok(!integrated(e));
  for(const change of [
    {NOTES_STORAGE_MODE:"memory"},{NOTES_QA_BRANCH:"main"},{NOTES_PREVIEW_SHA:"invalid"},
    {NOTES_SENDER_SECRET:""},{NOTES_QA_PASSWORD:e.ARCHIVE_QA_PASSWORD},
    {NOTES_INGRESS:"direct"},{NOTES_DATABASE_URL:"hidden"},{NOTES_BACKUP_DATABASE_URL:"hidden"},
    {NOTES_POSTGRES_SOCKET:"/tmp"},{NOTES_QA_ENDPOINT:"alternate"},{NOTES_BYPASS:"1"},
    {ARCHIVE_PREVIEW_DATABASE_URL:"hidden"},{VERCEL_AUTOMATION_BYPASS_SECRET:"x"},
  ]) assert.equal(operatorPreview({...e,...change}),false);
  assert.ok(!integrated({...prior,ARCHIVE_ONE_SHOT_RESEND_KEY:e.ARCHIVE_ONE_SHOT_RESEND_KEY}));
});
