import { test } from "node:test";
import assert from "node:assert/strict";
import { host, preview, instant } from "./combined-fixture";
import { randomBytes } from "node:crypto";
import { hasReviewSession } from "../scripts/archive-preview/review-session";
import { reviewForm } from "../scripts/archive-preview/review-form";
import { Limited } from "../lib/archive/postcards/domain";
import type { Quota } from "../lib/archive/postcards/store";

test("review form is bound to the protected preview and a short window", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const origin = "https://" + host;
  const time=instant/1000;
  t.mock.method(Date,"now",()=>instant);
  const env=preview();
  const password=env.ARCHIVE_REVIEW_PASSWORD;
  const pin={host,sha:env.ARCHIVE_PREVIEW_SHA,until:time+900};
  process.env={...saved,...env};
  const base={host,forwarded:"for=203.0.113.19;host=conflict.invalid;proto=http","x-forwarded-proto":"https","x-forwarded-for":"192.0.2.1"};
  const url = origin + "/archive-review";
  const pass = "password=" + password;
  const req = (body=pass, fields={}, path=url) => new Request(path, { method:"POST", body,
    headers:{...base,origin,"content-type":"application/x-www-form-urlencoded","content-length":String(body.length),
      "sec-fetch-site":"same-origin","x-vercel-forwarded-for":"192.0.2.1", ...fields} });
  let calls = 0;
  const limiter = { async allow(...q:Quota[]) {
    calls++;
    assert.deepEqual(q.map(x=>[x.limit,x.seconds,x.key.length]),[[30,600,32],[5,600,32]]);
  } };
  const get = await reviewForm(new Request(url,{headers:base}),pin,limiter);
  assert.equal(get.status,200);
  assert.ok(!(await get.text()).includes(password));
  assert.equal(get.headers.get("www-authenticate"),null);
  for (const request of [req(pass,{origin:"null"}),req(pass,{host:"wrong.invalid"}),
    req(pass,{"sec-fetch-site":"cross-site"}),req(pass,{"x-vercel-forwarded-for":"unknown"}),
    req(pass,{"content-type":"text/plain"}),req(pass,{},url+"?next=/"),req("x".repeat(513))]) {
    assert.equal((await reviewForm(request,pin,limiter)).status,404);
  }
  assert.equal(calls,0);
  for (const body of ["password=incorrect",pass+"&"+pass,pass+"&next=/"]) {
    const denied = await reviewForm(req(body),pin,limiter);
    assert.equal(denied.status,403);
    assert.ok(!denied.headers.has("set-cookie") && !(await denied.text()).includes(password));
  }
  for (const [error,status] of [[new Limited(),429],[Error(password),503]] as const) {
    const denied = await reviewForm(req(),pin,{async allow(){throw error;}});
    assert.equal(denied.status,status);
    assert.ok(!denied.headers.has("set-cookie") && !(await denied.text()).includes(password));
  }
  const result = await reviewForm(req(),pin,limiter);
  assert.equal(result.status,303);
  assert.equal(result.headers.get("location"),"/archive");
  const set = result.headers.get("set-cookie")!;
  assert.ok(!set.includes(password) && set.startsWith("__Host-") &&
    set.endsWith("Max-Age=600; Path=/; Secure; HttpOnly; SameSite=Strict"));
  const cookie = set.split(";")[0];
  const active = (value:string, p=pin) => hasReviewSession(new Headers({...base,cookie:value}),p);
  assert.ok(await active(cookie));
  assert.ok(!await active(cookie+"; "+cookie));
  assert.ok(!await active(cookie.slice(0,-1) + (cookie.endsWith("0") ? "1":"0")));
  assert.ok(!await active(cookie,{...pin,until:time-1}));
  assert.ok(!await active(cookie,{...pin,until:pin.until+1}));
  assert.ok(!await active(cookie,{...pin,sha:"b".repeat(40)}));
  process.env.ARCHIVE_REVIEW_END_MS=String(instant+45000);
  const short = await reviewForm(req(),{...pin,until:time+45},limiter);
  assert.ok(/Max-Age=4[0-5];/.test(short.headers.get("set-cookie")!));
  process.env.ARCHIVE_REVIEW_END_MS=env.ARCHIVE_REVIEW_END_MS;
  t.mock.method(Date,"now",()=> (time+601)*1000);
  assert.ok(!await active(cookie));
  t.mock.method(Date,"now",()=>instant);
  process.env.ARCHIVE_REVIEW_PASSWORD = randomBytes(32).toString("base64url");
  assert.ok(!await active(cookie));
  process.env.VERCEL_ENV = "production";
  assert.equal((await reviewForm(req(),pin,limiter)).status,404);
});
