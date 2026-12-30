import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { HEAD, POST } from "../../app/api/notes/route";
import { ingress } from "../../lib/sticky-notes/ingress";
import { identify } from "../../lib/sticky-notes/sender";
import { notesMode } from "../../lib/sticky-notes/mode";
import { operatorTarget, operatorTransaction } from "../../scripts/notes/operator";

const host = "example-qa.vercel.app";
const origin = "https://" + host;
const address = "192.0.2.10";
const endpoint = "ep-test.ap-southeast-1.aws.neon.tech";
function preview() {
  const url = new URL("postgresql://ep-test-pooler.ap-southeast-1.aws.neon.tech/sticky_notes_qa");
  url.username = "sticky_notes_qa";
  url.password = randomBytes(12).toString("hex");
  return {
    VERCEL: "1", VERCEL_URL: host, VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
    VERCEL_GIT_COMMIT_REF: "preview/sticky-notes-qa", VERCEL_GIT_COMMIT_SHA: "1".repeat(40),
    NOTES_INGRESS: "vercel-direct-preview", NOTES_STORAGE_MODE: "neon", NOTES_DATABASE_URL: url.href,
    NOTES_SENDER_SECRET: randomBytes(32).toString("hex"), NOTES_PREVIEW_SHA: "1".repeat(40),
    NOTES_QA_BRANCH: "br-test", NOTES_QA_ENDPOINT: endpoint,
  };
}

function req(overrides = {}, method = "HEAD") {
  return new Request(origin + "/api/notes", { method, headers: {
    host, origin, "x-notes-session": "1", "x-forwarded-proto": "https",
    "x-vercel-forwarded-for": address, "x-forwarded-for": address, ...overrides,
  } });
}

test("direct ingress requires platform, reviewed SHA, preview branch and pinned DB", t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  const env = preview();
  process.env = { ...original, ...env };
  assert.equal(notesMode(), "neon");
  const res = HEAD(req());
  assert.equal(res.status, 204);
  const cookie = res.headers.get("Set-Cookie")!;
  assert.ok(["Secure", "HttpOnly", "SameSite=Strict", "Path=/api/notes"].every(k => cookie.includes(k)));
  assert.ok(!cookie.includes(address));
  for (const k of Object.keys(env)) {
    delete process.env[k];
    assert.equal(HEAD(req()).status, 404, k);
    process.env = { ...original, ...env };
  }
  for (const change of [{ VERCEL_ENV: "production" }, { VERCEL_TARGET_ENV: "production" },
    { VERCEL_GIT_COMMIT_REF: "main" }, { NOTES_PREVIEW_SHA: "2".repeat(40) },
    { NOTES_QA_ENDPOINT: "ep-other.ap-southeast-1.aws.neon.tech" }, { NOTES_STORAGE_MODE: "memory" }]) {
    process.env = { ...original, ...env, ...change };
    assert.equal(HEAD(req()).status, 404);
  }
});

test("unverifiable or ambiguous ingress never reaches a write", async t => {
  const original = process.env;
  process.env = { ...original, ...preview() };
  t.after(() => { process.env = original; });
  for (const bad of [{ host: "localhost" }, { "x-forwarded-host": "other.invalid" },
    { "x-forwarded-proto": "http" }]) assert.equal((await POST(req(bad, "POST"))).status, 404);
  for (const bad of [
    { origin: "https://other.invalid" }, { "x-forwarded-for": "203.0.113.10" },
    { "x-real-ip": "198.51.100.8" }, { forwarded: "for=192.0.2.1" },
    ...["", "bad", "fe80::1%zone", "192.0.2.10, 192.0.2.10", "192.0.2.10:443"].map(s =>
      ({ "x-forwarded-for": s, "x-vercel-forwarded-for": s })),
  ]) {
    assert.equal(HEAD(req(bad)).status, 403);
    assert.equal((await POST(req(bad, "POST"))).status, 403);
  }
  for (const key of ["x-vercel-forwarded-for", "x-forwarded-for", "origin"]) {
    const r = req({}, "POST");
    r.headers.delete(key);
    assert.equal((await POST(r)).status, 403);
  }
  const from = (peer: string) => {
    const r = req({ "x-vercel-forwarded-for": peer, "x-forwarded-for": peer });
    return identify(r, ingress(r)!.peer!).network;
  };
  assert.ok(from("2001:db8::1")[0] === from("2001:db8::2")[0]);
  assert.ok(from(address)[0] !== from("192.0.2.11")[0]);
});

test("operator rejects deployment, ambient credentials, production and remote write targets", t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  for (const flags of [{}, { NOTES_OPERATOR_ENV: "production" }, { NOTES_OPERATOR_ENV: "local-restore", VERCEL: "1" },
    { NOTES_OPERATOR_ENV: "local-qa", NODE_ENV: "production" as const }, { NOTES_OPERATOR_ENV: "local-qa", DATABASE_URL: "unused" }]) {
    process.env = { ...original, ...flags };
    for (const job of ["backup","recover","migrate"] as const) assert.throws(() => operatorTarget(job));
  }
  process.env = { ...original, NOTES_OPERATOR_ENV: "neon-preview" };
  for (const job of ["recover","migrate"] as const) assert.throws(() => operatorTarget(job));
});

test("mocked Neon control plane refuses default, protected or mismatched targets before SQL", async t => {
  const original = process.env;
  const url = new URL("postgresql://" + endpoint + "/sticky_notes_qa");
  url.username = "sticky_notes_backup";
  url.password = randomBytes(12).toString("hex");
  process.env = { ...original, NOTES_OPERATOR_ENV: "neon-preview", NOTES_QA_ENDPOINT: endpoint,
    NOTES_QA_BRANCH: "br-test", NOTES_QA_BRANCH_NAME: "preview/test", NOTES_QA_PROJECT: "sample",
    NOTES_NEON_READ_KEY: "mock", NOTES_BACKUP_DATABASE_URL: url.href };
  t.after(() => { process.env = original; });
  const branch = { id: "br-test", name: "preview/test", project_id: "sample", default: false,
    protected: false, parent_id: "br-root" };
  let change = {};
  t.mock.method(globalThis, "fetch", async (path: string, options: RequestInit) => {
    assert.equal(options.redirect, "error");
    assert.ok(!options.method || options.method === "GET");
    return Response.json(path.includes("/branches/") ? { branch: { ...branch, ...change } } :
      { endpoint: { id: "ep-test", project_id: "sample", host: endpoint, branch_id: "br-other" } });
  });
  for (change of [{ default: true }, { protected: true }, { primary: true }, { name: "main" },
    { project_id: "other" }, { id: "br-other" }, { default: undefined }, {}]) {
    await assert.rejects(operatorTransaction("backup", true, async () => assert.fail()), /verified disposable|does not belong/);
  }
});
