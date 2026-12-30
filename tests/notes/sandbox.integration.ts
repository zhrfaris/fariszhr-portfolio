import { strict as assert } from "node:assert";
import { test } from "node:test";
import { connection, directHost } from "../../scripts/archive-preview/db/sandbox";
import { cutoff } from "../../scripts/archive-preview/sandbox";
import { integrated } from "../../scripts/archive-preview/target";
import { allowed } from "../../scripts/archive-preview/control";
import { host, instant, preview, signed } from "../combined-fixture";

test("combined preview pins the pooled host and uses separate credentials with verified TLS",t=>{
  t.mock.method(Date,"now",()=>instant);
  const env={...preview(),NODE_ENV:"test" as const};
  for (const role of ["sticky_notes_qa","archive_qa"] as const) {
    const config=connection(role,{...env,DATABASE_URL:"ignored",PORTFOLIO_DATABASE_URL:"ignored",PGHOST:"ignored"});
    assert.equal(config.username,role);
    assert.equal(config.password,role==="archive_qa"?env.ARCHIVE_QA_PASSWORD:env.NOTES_QA_PASSWORD);
    assert.equal(config.database,"neondb");
    assert.equal(config.host,directHost.replace(".","-pooler."));
    assert.deepEqual(config.ssl,{servername:config.host,rejectUnauthorized:true,minVersion:"TLSv1.2"});
    assert.ok(!config.prepare && !config.fetch_types && config.max<=2);
    for(const change of [
      {ORIGIN_QA_DIRECT_HOST:config.host},{ORIGIN_QA_DIRECT_HOST:"ep-other.ap-southeast-1.aws.neon.tech"},
      {ORIGIN_QA_DIRECT_HOST:directHost+".invalid"},
      {ORIGIN_QA_DIRECT_HOST:directHost+"?sslmode=disable"},
      {PGSSLMODE:"prefer"},{PGCHANNELBINDING:"require"},{NODE_TLS_REJECT_UNAUTHORIZED:"0"},
      {ARCHIVE_DELIVERY:"resend-test"},{RESEND_API_KEY:"forbidden"},{NOTES_QA_PASSWORD:env.ARCHIVE_QA_PASSWORD},
      {NOTES_DATABASE_URL:"invalid"},{ARCHIVE_PREVIEW_DATABASE_URL:"invalid"},{VERCEL_ENV:"production"},
      {VERCEL_GIT_COMMIT_REF:"main"},{ARCHIVE_REVIEW_END_MS:String(instant)},
    ]) assert.throws(()=>connection(role,{...env,...change}),/Sandbox disabled/);
  }
  t.mock.method(Date,"now",()=>cutoff-1000);
  assert.ok(!integrated({...env,ARCHIVE_REVIEW_START_MS:String(cutoff-2000),ARCHIVE_REVIEW_END_MS:String(cutoff+1)}));
});

test("Node requires exactly one valid session and rechecks SHA, host, window and secret",t=>{
  const old=process.env;
  t.after(()=>{process.env=old;});
  t.mock.method(Date,"now",()=>instant);
  process.env={...old,...preview()};
  const cookie=signed();
  const check=(extra={})=>allowed(new Headers({host,cookie,"x-forwarded-proto":"https",...extra}));
  assert.ok(check());
  for(const extra of [{cookie:""},{cookie:cookie+"; "+cookie},{host:"alias.vercel.app"},
    {cookie:cookie+"x"},{cookie:"",authorization:"Basic invalid"},{"sec-fetch-site":"cross-site"}])
    assert.ok(!check(extra));
  const save=process.env;
  const other="a".repeat(40);
  for(const changes of [{ARCHIVE_PREVIEW_SHA:other,VERCEL_GIT_COMMIT_SHA:other,NOTES_PREVIEW_SHA:other},
      {ARCHIVE_REVIEW_END_MS:String(instant+700000)},{ARCHIVE_REVIEW_PASSWORD:preview().ARCHIVE_REVIEW_PASSWORD}]) {
    process.env={...save,...changes};
    assert.ok(!check());
  }
  process.env=save;
  t.mock.method(Date,"now",()=>instant+600000);
  assert.ok(!check());
});
