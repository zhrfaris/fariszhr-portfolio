import { test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { review } from "../scripts/archive-preview/review";
import { reviewForm } from "../scripts/archive-preview/review-form";
import { reviewPins } from "../scripts/archive-preview/review-session";
import { host, instant, preview } from "./combined-fixture";

test("form GET denials are fixed labels only and preserve both gates",async t=>{
  const saved=process.env;
  t.after(()=>{process.env=saved;});
  process.env={...saved,...preview()};
  t.mock.method(Date,"now",()=>instant);
  const logs:unknown[][]=[];
  t.mock.method(console,"warn",(...args:unknown[])=>{logs.push(args);});
  const base={host,"x-forwarded-host":host,"x-forwarded-proto":"https",
    "x-forwarded-for":"192.0.2.1","x-vercel-forwarded-for":"192.0.2.1","x-real-ip":"192.0.2.1",
    "sec-fetch-site":"none","sec-fetch-mode":"navigate","sec-fetch-dest":"document",
    cookie:"test=private",referer:"https://private.invalid/"};
  const req=(fields={},path="/archive-review",method="GET")=>
    new NextRequest("https://"+host+path,{method,headers:{...base,...fields}});
  const node=(r:Request)=>reviewForm(r,reviewPins(),{async allow(){assert.fail("unexpected quota write");}});
  for(const site of ["none","same-origin"]) {
    const r=req({"sec-fetch-site":site});
    assert.equal((await review(r))?.status,200);
    assert.equal((await node(r)).status,200);
  }
  for(const [fields,reason] of [
    [{"sec-fetch-site":"cross-site"},"cross-site"],[{"sec-fetch-site":"private"},"site"],
    [{host:"alias.invalid"},"host"],[{"x-forwarded-host":"alias.invalid"},"forwarded-host"],
    [{origin:"https://private.invalid"},"origin"],[{"x-forwarded-proto":"http"},"proto"],
    [{forwarded:"for=192.0.2.1","sec-fetch-site":"cross-site"},"forwarded+cross-site"],
  ] as const) {
    const r=req(fields);
    for(const [layer,res] of [["edge",await review(r)],["node",await node(r)]] as const) {
      assert.equal(res?.status,404);
      assert.equal(res.headers.get("cache-control"),"private, no-store");
      assert.equal(await res.text(),"");
      assert.deepEqual(logs.shift(),["qa.form."+layer+"."+reason]);
    }
  }
  assert.equal((await node(req({},"/archive-review?hidden=private"))).status,404);
  assert.deepEqual(logs.shift(),["qa.form.node.query"]);
  const cross={"sec-fetch-site":"cross-site"};
  assert.equal((await review(req(cross,"/archive")))?.status,404);
  const post=req(cross,"/archive-review","POST");
  assert.equal((await review(post))?.status,404);
  assert.equal((await node(post)).status,404);
  delete process.env.VERCEL_TARGET_ENV;
  assert.equal((await review(req()))?.status,404);
  assert.deepEqual(logs,[["qa.form.edge.VERCEL_TARGET_ENV"]]);
});
