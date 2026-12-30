import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { review } from "../scripts/archive-preview/review";
import { reviewForm } from "../scripts/archive-preview/review-form";
import { reviewPins } from "../scripts/archive-preview/review-session";
import { host, instant, preview } from "./combined-fixture";

test("Forwarded cannot supply authority, change the review URL or override either gate",async t=>{
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env={...saved,...preview()};
  t.mock.method(Date,"now",()=>instant);
  const origin="https://"+host;
  const forwarded="for=203.0.113.19;host=conflict.invalid;proto=http";
  const base={host,forwarded,"x-forwarded-host":host,"x-forwarded-proto":"https",
    "x-forwarded-for":"192.0.2.1","x-vercel-forwarded-for":"192.0.2.1","x-real-ip":"192.0.2.1",
    "sec-fetch-site":"none","sec-fetch-mode":"navigate","sec-fetch-dest":"document"};
  const req=(fields={},path="/archive-review",method="GET")=>
    new NextRequest(origin+path,{method,headers:{...base,...fields}});
  const node=(r:Request)=>reviewForm(r,reviewPins(),{async allow(){assert.fail("unexpected quota write");}});
  for(const site of ["none","same-origin"]) {
    const r=req({"sec-fetch-site":site});
    assert.equal((await review(r))?.status,200);
    assert.equal(r.nextUrl.href,origin+"/archive-review");
    const form=await node(r);
    assert.equal(form.status,200);
    assert.equal(form.headers.get("location"),null);
    const html=await form.text();
    assert.ok(html.includes('action="/archive-review"') && !html.includes("conflict.invalid"));
  }
  const redirect=await review(req({},"/archive"));
  assert.equal(redirect?.status,303);
  assert.equal(redirect.headers.get("location"),origin+"/archive-review");
  for(const fields of [
    {"sec-fetch-site":"cross-site"},{"sec-fetch-site":"same-site"},{"sec-fetch-site":"private"},
    {host:"alias.invalid"},{"x-forwarded-host":"alias.invalid"},{"x-forwarded-proto":"http"},
    {origin:"https://private.invalid"},{host:"alias.invalid",forwarded:"host="+host+";proto=https"},
  ]) {
    const r=req(fields);
    for(const res of [await review(r),await node(r)]) {
      assert.equal(res?.status,404);
      assert.equal(res.headers.get("cache-control"),"private, no-store");
      assert.equal(await res.text(),"");
    }
  }
  assert.equal((await node(req({},"/archive-review?hidden=private"))).status,404);
  const cross={"sec-fetch-site":"cross-site",origin};
  assert.equal((await review(req(cross,"/archive")))?.status,404);
  const post=req(cross,"/archive-review","POST");
  assert.equal((await review(post))?.status,404);
  assert.equal((await node(post)).status,404);
  delete process.env.VERCEL_TARGET_ENV;
  assert.equal((await review(req()))?.status,404);
  assert.equal((await node(req())).status,404);
});
