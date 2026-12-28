import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { sharedLimit, clientRule, studyRule } from "../lib/cases/firewall";
import { releaseIssues } from "../lib/cases/release";
import { configuredStorage, r2Storage } from "../lib/cases/storage";
import { publishedStudies, studyPath, studyAt } from "../content/portfolio";
import { redirects } from "../content/routes";

const random = () => randomBytes(32).toString("hex");

const restricted = publishedStudies.map((entry) => ({
  ...entry,
  access: { kind: "restricted" as const, passwordEnv: entry.directory.toUpperCase().replaceAll("-", "_") + "_PASSWORD_HASH" },
}));

function fixture(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production",
    VERCEL_URL: "fixture.vercel.app", CASE_STORAGE: "r2",
    CASE_SESSION_SECRET: random(), RATE_LIMIT_SECRET: random(),
    R2_ACCOUNT_ID: random().slice(0, 32), R2_RELEASE: "test", R2_BUCKET: "fixture",
    R2_ACCESS_KEY_ID: random(), R2_SECRET_ACCESS_KEY: random(),
  };
  for (const study of restricted) {
    env[study.directory.toUpperCase().replaceAll("-", "_") + "_MANIFEST_SHA256"] = random();
    if (study.access.kind === "restricted")
      env[study.access.passwordEnv] = "scrypt-v1:" + random().slice(0, 32) + ":" + random();
  }
  return env;
}

test("legacy paths resolve once and every published case has one destination", () => {
  const sources = new Set(redirects.map((r) => r.source));
  assert.equal(redirects.length, sources.size);
  for (const r of redirects) assert(!sources.has(r.destination));
  for (const study of publishedStudies) assert.equal(studyAt(studyPath(study)), study);
});

test("public and draft entries need no storage, firewall or password variables", (t) => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = { NODE_ENV: "production", VERCEL: "1" };
  const entry = { ...restricted[0], access: { kind: "public" as const, mediaDigest: random() } };
  assert.deepEqual(releaseIssues([entry, { ...restricted[1], status: "draft" }]), []);
  assert(releaseIssues([entry, restricted[1]]).includes(restricted[1].access.passwordEnv));
  assert(!releaseIssues([entry, restricted[1]]).includes(restricted[0].access.passwordEnv));
});

test("release preflight checks every required setting without contacting a provider", (t) => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  assert.deepEqual(releaseIssues(restricted), []);
  for (const key of Object.keys(process.env).filter((k) => k !== "NODE_ENV")) {
    const prev = process.env[key];
    delete process.env[key];
    assert(releaseIssues(restricted).includes(key), key);
    process.env[key] = prev;
  }
  process.env.CASE_STORAGE = "local";
  assert.throws(configuredStorage);
  process.env.RATE_LIMIT_SECRET = process.env.CASE_SESSION_SECRET;
  assert(releaseIssues(restricted).some((v) => v.startsWith("Separate")));
});

test("firewall SDK uses shared case and client buckets and fails closed on service errors", async (t) => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  const calls = new Map<string, number>();
  let forced = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const id = headers.get("x-vercel-rate-limit-api");
    assert.equal(url, "https://fixture.vercel.app/.well-known/vercel/rate-limit-api/" + id);
    assert(init.signal && (id === clientRule || id === studyRule));
    const key = headers.get("x-vercel-rate-limit-key")!;
    assert(key && !key.includes("192.0.2."));
    const n = (calls.get(key) ?? 0) + 1;
    calls.set(key, n);
    return new Response(null, { status: forced || (n > (id === clientRule ? 5 : 30) ? 429 : 204) });
  });
  for (let i = 0; i < 5; i++) assert.equal(await sharedLimit("a", "192.0.2.1"), "allowed");
  assert.equal(await sharedLimit("a", "192.0.2.1"), "limited");
  assert.equal(await sharedLimit("b", "192.0.2.1"), "allowed");
  for (let i = 2; i <= 26; i++) assert.equal(await sharedLimit("a", "192.0.2." + i), "allowed");
  assert.equal(await sharedLimit("a", "192.0.2.27"), "limited");
  for (forced of [403, 404, 500]) assert.equal(await sharedLimit("c", "::1"), "unavailable");
  assert.equal(await sharedLimit("a", null), "unavailable");
  assert.equal(await sharedLimit("a", "::1", async () => { throw Error("timeout"); }), "unavailable");
  process.env.VERCEL_URL = "invalid.example";
  assert.equal(await sharedLimit("a", "::1"), "unavailable");
});

test("R2 video refuses invalid metadata, version, interval, length or status", async (t) => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  const hash = random();
  let mode = "metadata";
  t.mock.method(globalThis, "fetch", async (req: Request) => {
    if (req.method === "HEAD") return new Response(null, { headers: {
      etag: '"one"', "content-length": "4", "x-amz-meta-sha256": mode === "metadata" ? random() : hash,
    } });
    return new Response("ab", { status: mode === "status" ? 200 : 206, headers: {
      etag: mode === "etag" ? '"two"' : '"one"',
      "content-range": mode === "interval" ? "bytes 1-2/4" : "bytes 0-1/4",
      "content-length": mode === "length" ? "3" : "2",
    } });
  });
  const store = r2Storage();
  await assert.rejects(store.media("case", "file.mp4", hash));
  for (mode of ["status", "etag", "interval", "length"]) {
    const m = await store.media("case", "file.mp4", hash);
    await assert.rejects(m.stream({ start: 0, end: 1 }));
  }
});
