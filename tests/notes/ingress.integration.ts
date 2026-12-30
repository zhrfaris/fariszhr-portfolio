import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { target } from "../../lib/sticky-notes/config";
import { ingress } from "../../lib/sticky-notes/ingress";
import { identify, networkTags, senderCookie } from "../../lib/sticky-notes/sender";
import { GET, HEAD, POST } from "../../app/api/notes/route";

test("Notes is opt-in, requires direct verified ingress, independent of other site services", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const env = {
    NODE_ENV: "test" as const,
    VERCEL:"1", VERCEL_ENV:"production", VERCEL_TARGET_ENV:"production", VERCEL_GIT_COMMIT_REF:"main",
    VERCEL_GIT_REPO_OWNER:"zhrfaris", VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio",
    STUDIO_NOTES_SENDER_SECRET:randomBytes(32).toString("hex"), STUDIO_NOTES_PASSWORD:randomBytes(24).toString("hex"),
    STUDIO_NOTES_DIRECT_HOST:"ep-fancy-salad-bsjzb9pb.c-7.ap-southeast-1.aws.neon.tech",
    STUDIO_NOTES_BRANCH:"br-green-fog-bs47zre9", STUDIO_NOTES_ENDPOINT:"ep-fancy-salad-bsjzb9pb", STUDIO_NOTES_ENABLED:"1",
  };
  assert.equal(target({}), null);
  const host = "www.farisazhar.com";
  const origin = "https://" + host;
  const url = origin + "/api/notes";
  const h = { host, "x-forwarded-proto":"https", "x-forwarded-host":host,
    "x-vercel-forwarded-for":"192.0.2.30", "x-forwarded-for":"192.0.2.30", "x-notes-session":"1" };
  function req(headers: Record<string,string> = {}, path = url, method = "GET") {
    return new Request(path, {method, headers:{...h,...headers}});
  }
  const handlers = { GET, HEAD, POST };
  for (const change of [
    {STUDIO_NOTES_ENABLED:undefined}, {STUDIO_NOTES_ENABLED:"0"}, {VERCEL_ENV:"preview"},
    {VERCEL_GIT_REPO_OWNER:"other"}, {VERCEL_GIT_REPO_SLUG:"other"},
    {VERCEL_TARGET_ENV:"preview"}, {VERCEL_GIT_COMMIT_REF:"other"}, {STUDIO_NOTES_PASSWORD:undefined},
    {STUDIO_NOTES_POOL_HOST:"localhost"}, {STUDIO_NOTES_DIRECT_HOST:"localhost"},
    {STUDIO_NOTES_DIRECT_HOST:env.STUDIO_NOTES_DIRECT_HOST.replace(".c-", "-pooler.c-")},
    {STUDIO_NOTES_BRANCH:"br-other"}, {PGHOSTADDR:"127.0.0.1"}, {PGSERVICE:"other"},
    {PGCHANNELBINDING:"disable"}, {PGSSLROOTCERT:"other"}, {PGSSLMODE:"disable"}, {STUDIO_NOTES_ENDPOINT:"ep-other"}, {PGOPTIONS:"alternate"},
    {STUDIO_MODERATOR_PASSWORD:"invalid"}, {STUDIO_BACKUP_PASSWORD:"invalid"}, {STUDIO_OWNER_PASSWORD:"invalid"},
    {STUDIO_NOTES_BRANCH:undefined}, {STUDIO_NOTES_ENDPOINT:undefined}, {STUDIO_NOTES_DIRECT_HOST:undefined},
    {STUDIO_NOTES_PASSWORD:env.STUDIO_NOTES_SENDER_SECRET},
    {STUDIO_NOTES_SOCKET:"/tmp/studio-notes-aaa"}, {STUDIO_NOTES_SENDER_SECRET:""},
  ]) {
    process.env = {...env, ...change};
    assert.equal(target(), null);
    for (const [method, handler] of Object.entries(handlers)) assert.equal((await handler(req({}, url, method))).status,404);
  }
  process.env = env;
  assert.equal(target()?.kind, "production");
  const internal = "https://localhost/api/notes";
  const apex = "farisazhar.com";
  for (const path of [url, internal]) {
    assert.equal(ingress(req({}, path))?.origin, origin);
    assert.equal(ingress(req({}, path))?.peer, "192.0.2.30");
    assert.equal(HEAD(req({"x-real-ip":"192.0.2.30"}, path, "HEAD")).status, 204);
    // Reach the payload validator without a connection or a write.
    assert.equal((await POST(req({origin, "content-type":"application/json"}, path, "POST"))).status, 400);
    for (const [method, handler] of Object.entries(handlers)) {
      const missing = req({}, path, method);
      missing.headers.delete("x-forwarded-host");
      assert.equal((await handler(missing)).status,404);
      for (const headers of Array.of<Record<string,string>>(
        {host:apex}, {"x-forwarded-host":apex}, {host:apex, "x-forwarded-host":apex},
        {host:"other.invalid"}, {"x-forwarded-host":"other.invalid"}, {"x-forwarded-host":host+", "+apex},
        {"sec-fetch-site":"cross-site"}, {"x-forwarded-proto":"http"},
      )) assert.equal((await handler(req(headers, path, method))).status,404);
      for (const wrong of ["https://"+apex,"https://other.invalid","http://"+host,"null"]) {
        assert.equal((await handler(req({origin:wrong}, path, method))).status, method==="GET"?404:403);
      }
    }
  }
  for (const wrong of ["https://"+apex,"https://other.invalid","http://"+host,"http://localhost"])
    assert.equal(ingress(req({}, wrong+"/api/notes")),null);
  for (const headers of Array.of<Record<string,string>>({"x-forwarded-for":"192.0.2.4, 192.0.2.30"},
    {"x-vercel-forwarded-for":"192.0.2.31"}, {"x-real-ip":"192.0.2.31"})) {
    assert.equal(HEAD(req(headers,url,"HEAD")).status,403);
    assert.equal((await POST(req({...headers,origin},url,"POST"))).status,403);
  }
  assert.equal((await POST(req({},url,"POST"))).status,403);
  const cookie = senderCookie(req());
  assert.match(cookie,/HttpOnly; SameSite=Strict; Path=\/api\/notes; Max-Age=3600; Secure$/);
  const signed = req({cookie:cookie.split(";")[0]});
  const visitor = identify(signed, "192.0.2.30");
  assert.notEqual(visitor.tag, identify(req({cookie:cookie.split(";")[0]+"x"}), "192.0.2.30").tag);
  assert.equal(visitor.fingerprint(" Hello "),visitor.fingerprint("hello"));
  assert.deepEqual(networkTags("::ffff:192.0.2.30"),visitor.network);
  assert.deepEqual(networkTags("2001:db8::1"),networkTags("2001:db8::2"));
  assert.equal(networkTags("192.0.2.30",0)[0],networkTags("192.0.2.30",3600000)[1]);
});
