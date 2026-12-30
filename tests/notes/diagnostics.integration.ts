import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import "../../lib/sticky-notes/connection";
import { endpointId, studioBranch, studioHost, target } from "../../lib/sticky-notes/config";

test("ingress diagnostics are opt-in, bounded and contain only fixed failure codes", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  // Replace the repository before loading the handlers. Never open a real connection.
  const connection = require.cache[require.resolve("@/lib/sticky-notes/connection")]!;
  const original = connection.exports;
  t.after(() => { connection.exports = original; });
  const proveWindow = t.mock.fn(() => ({message:"canary"}));
  const repo = { proveWindow, visible: t.mock.fn(() => []), attach: t.mock.fn(() => ({ created: true, note: {} })) };
  const notesRepository = t.mock.fn(() => repo);
  connection.exports = { notesRepository };
  const { GET, HEAD, POST } = await import("../../app/api/notes/route");
  const logs: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => logs.push(args));
  const env = {
    NODE_ENV: "test" as const, VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_NOTES_ENABLED: "1", STUDIO_NOTES_DIAGNOSTICS: "1", STUDIO_NOTES_SENDER_SECRET: randomBytes(32).toString("hex"),
    STUDIO_NOTES_PASSWORD: randomBytes(24).toString("hex"), STUDIO_NOTES_DIRECT_HOST: studioHost,
    STUDIO_NOTES_BRANCH: studioBranch, STUDIO_NOTES_ENDPOINT: endpointId,
  };
  const host = "www.farisazhar.com";
  const url = "https://" + host + "/api/notes";
  function request(method = "GET", path = url) {
    return new Request(path, { method, headers: {
      host, "x-forwarded-host": host, "x-forwarded-proto": "https", "x-notes-session": "1",
      "x-forwarded-for": "192.0.2.1", "x-vercel-forwarded-for": "192.0.2.1", cookie: "private=canary",
    } });
  }
  function check(code?: string) {
    if (code === "vercel") {
      const snapshot = ["[studio-transport]", JSON.stringify({ preload: "absent", VERCEL: "mismatch" })];
      assert.deepEqual(logs.splice(0), [snapshot, ["[studio-ingress]", code], snapshot]);
      return;
    }
    const expected = code ? [["[studio-ingress]", code]] : [];
    if (code === "preload") expected.push(["[studio-preload]", "outside_scope"]);
    assert.deepEqual(logs.splice(0), expected);
  }
  for (const change of [{ VERCEL_ENV: "preview" }, { STUDIO_NOTES_ENABLED: "0" },
    { STUDIO_NOTES_DIAGNOSTICS: undefined }, { STUDIO_NOTES_DIAGNOSTICS: "0" }]) {
    process.env = { ...env, ...change, VERCEL_GIT_COMMIT_REF: "invalid" };
    assert.equal((await GET(request())).status, 404);
    check();
  }
  for (const [code, change] of Object.entries({
    sender: { STUDIO_NOTES_SENDER_SECRET: "invalid" }, socket: { STUDIO_NOTES_SOCKET: "invalid" },
    vercel: { VERCEL: "0" }, target_env: { VERCEL_TARGET_ENV: "preview" },
    git_ref: { VERCEL_GIT_COMMIT_REF: "other" }, git_owner: { VERCEL_GIT_REPO_OWNER: "other" },
    git_repo: { VERCEL_GIT_REPO_SLUG: "other" }, pool: { STUDIO_NOTES_POOL_HOST: "other" },
    tls: { NODE_TLS_REJECT_UNAUTHORIZED: "0" }, pg: { PGHOST: "other" }, openssl: { OPENSSL_CONF: "other" },
    cert: { SSL_CERT_FILE: "other" }, preload: { LD_PRELOAD: "other" }, privileged: { STUDIO_MAINTENANCE_KEY: "" },
    branch: { STUDIO_NOTES_BRANCH: "other" }, direct_host: { STUDIO_NOTES_DIRECT_HOST: "other" },
    endpoint: { STUDIO_NOTES_ENDPOINT: "other" }, password: { STUDIO_NOTES_PASSWORD: "invalid" },
    reuse: { STUDIO_NOTES_PASSWORD: env.STUDIO_NOTES_SENDER_SECRET },
  })) {
    process.env = { ...env, ...change };
    assert.equal(target(), null);
    check(); // No logging from static rendering or workers.
    const response = await GET(request());
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), "null");
    assert.equal(HEAD(request("HEAD")).status, 404);
    assert.equal((await POST(request("POST"))).status, 404);
    check(code);
  }

  process.env = env;
  assert.equal(HEAD(request("HEAD")).status, 204);
  assert.equal((await GET(request())).status, 400); // No area, so no database call.
  check();
  await t.test("diagnostics block reads and writes before body or repository access", async () => {
    const area = url + "?layout=desktop&left=0&top=0&right=1440&bottom=900";
    function submission() {
      const headers = request().headers;
      headers.set("origin", "https://" + host);
      headers.set("content-type", "application/json");
      headers.set("idempotency-key", "11111111-1111-4111-8111-111111111111");
      return new Request(url, { method: "POST", headers, body: JSON.stringify({ message: "Test" }) });
    }
    const post = submission();
    for (const res of [await POST(post), await POST(request("POST")), await GET(request("GET", area)),
      await GET(request("GET", url + "?invalid"))]) {
      assert.equal(res.status, 404);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(await res.text(), "null");
    }
    assert.equal(post.bodyUsed, false);
    assert.equal(notesRepository.mock.callCount(), 0);
    const proof = { ...env, STUDIO_NOTES_READ_PROOF:"runtime", STUDIO_EXPIRY_ENABLED:"0" };
    for (const change of [{STUDIO_NOTES_DIAGNOSTICS:"0"}, {STUDIO_EXPIRY_ENABLED:"1"},
      {STUDIO_NOTES_READ_PROOF:"expiry"}, {STUDIO_NOTES_READ_PROOF:"other"}, {VERCEL_ENV:"preview"}]) {
      process.env = { ...proof, ...change };
      assert.equal((await GET(request("GET", area))).status, 404);
      assert.equal((await POST(submission())).status, 404);
    }
    process.env = proof;
    assert.equal((await GET(request())).status, 400);
    assert.equal((await GET(request("GET", area + "0"))).status, 404);
    assert.equal((await POST(post)).status, 404);
    assert.equal(post.bodyUsed, false);
    assert.equal(notesRepository.mock.callCount(), 0);
    const success = await GET(request("GET", area));
    assert.equal(success.status, 200);
    assert.equal(success.headers.get("cache-control"), "no-store");
    assert.deepEqual(await success.json(), {read:true});
    proveWindow.mock.mockImplementationOnce(() => { throw Error("canary"); });
    const failed = await GET(request("GET", area));
    assert.equal(failed.status, 503);
    assert.equal(await failed.text(), "null");
    assert.equal(proveWindow.mock.callCount(), 2);
    assert.equal(repo.visible.mock.callCount(), 0);
    assert.equal(repo.attach.mock.callCount(), 0);
    logs.splice(0).forEach(line => assert.deepEqual(line, ["[studio-ingress]", "disabled"]));
    for (const flag of [undefined, "0", "true", "01"]) {
      process.env = { ...env, STUDIO_NOTES_DIAGNOSTICS: flag };
      assert.equal((await GET(request("GET", area))).status, 200);
      assert.equal((await POST(submission())).status, 201);
    }
    assert.equal(repo.visible.mock.callCount(), 4);
    assert.equal(repo.attach.mock.callCount(), 4);
    process.env = env;
    check();
  });
  for (const [code, key, value] of [
    ["host_missing", "host"], ["host", "host", "other.invalid"], ["fetch_site", "sec-fetch-site", "cross-site"],
    ["forward_host_missing", "x-forwarded-host"], ["forward_host", "x-forwarded-host", "other.invalid"],
    ["forward_proto_missing", "x-forwarded-proto"], ["forward_proto", "x-forwarded-proto", "http"],
    ["get_origin", "origin", "https://other.invalid"],
    ["peer_missing", "x-vercel-forwarded-for"], ["peer_zone", "x-vercel-forwarded-for", "fe80::1%eth0"],
    ["peer_format", "x-vercel-forwarded-for", "invalid"], ["peer_forward", "x-forwarded-for", "192.0.2.2"],
    ["peer_real", "x-real-ip", "192.0.2.2"],
  ]) {
    const peer = code.startsWith("peer_");
    const req = request(peer ? "HEAD" : "GET");
    if (value) req.headers.set(key, value);
    else req.headers.delete(key);
    for (let i = 0; i < 10; i++) assert.equal(peer ? HEAD(req).status : (await GET(req)).status, peer ? 403 : 404);
    check(code);
  }
  for (const [code, path] of [["path", url + "/other"], ["query", url + "?private=canary"],
    ["url_origin", "https://other.invalid/api/notes"], ["url_protocol", "http://" + host + "/api/notes"]]) {
    assert.equal(HEAD(request("HEAD", path)).status, 404);
    check(code);
  }
});
