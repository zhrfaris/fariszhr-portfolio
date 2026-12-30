import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { HEAD, POST } from "../../app/api/notes/route";
import { ingress } from "../../lib/sticky-notes/ingress";
import { identify } from "../../lib/sticky-notes/sender";
import { notesMode } from "../../lib/sticky-notes/mode";
import { qa } from "../../lib/sticky-notes/qa-target";
import { operatorTarget, operatorTransaction, verifiedBackupOptions } from "../../scripts/notes/operator";

import { host, instant, preview, signed } from "../combined-fixture";
const origin = "https://" + host;
const address = "192.0.2.10";
const endpoint = qa.host;
let cookie:string;
function req(overrides = {}, method = "HEAD") {
  return new Request(origin + "/api/notes", { method, headers: {
    host, origin, cookie, "x-notes-session": "1", "x-forwarded-proto": "https",
    "x-vercel-forwarded-for": address, "x-forwarded-for": address, ...overrides,
  } });
}

test("direct ingress requires platform, reviewed SHA, preview branch and pinned DB", t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  t.mock.method(Date,"now",()=>instant);
  const env = preview();
  process.env = { ...original, ...env };
  cookie=signed();
  assert.equal(notesMode(), "sandbox");
  assert.equal(HEAD(req({cookie:""})).status,404);
  const res = HEAD(req());
  assert.equal(res.status, 204);
  const sender = res.headers.get("Set-Cookie")!;
  assert.ok(["Secure", "HttpOnly", "SameSite=Strict", "Path=/api/notes"].every(k => sender.includes(k)));
  assert.ok(!sender.includes(address));
  for (const k of Object.keys(env)) {
    delete process.env[k];
    assert.equal(HEAD(req()).status, 404, k);
    process.env = { ...original, ...env };
  }
  for (const change of [{ VERCEL_ENV: "production" }, { VERCEL_TARGET_ENV: "production" },
    { VERCEL_GIT_COMMIT_REF: "main" }, { NOTES_PREVIEW_SHA: "2".repeat(40) },
    { NOTES_QA_ENDPOINT: "ep-other.ap-southeast-1.aws.neon.tech" }, { NOTES_STORAGE_MODE: "memory" },
    { NOTES_QA_BRANCH: qa.parent }, { NOTES_QA_BRANCH: "br-unknown" },
    { NOTES_DATABASE_URL: "postgresql://invalid/neondb" + "?channel_binding=require" },
    { NOTES_DATABASE_URL: "postgresql://invalid/neondb" + "?sslmode=disable" },
    { NOTES_DATABASE_URL: "postgresql://invalid/neondb" + "?sslmode=require&sslmode=prefer" }]) {
    process.env = { ...original, ...env, ...change };
    assert.equal(HEAD(req()).status, 404);
  }
});

test("unverifiable or ambiguous ingress never reaches a write", async t => {
  const original = process.env;
  t.mock.method(Date,"now",()=>instant);
  process.env = { ...original, ...preview() };
  cookie=signed();
  t.after(() => { process.env = original; });
  const forwarded="for=203.0.113.19;host=alternate.invalid;proto=http";
  const session=req({forwarded,"x-forwarded-host":host});
  assert.equal(HEAD(session).status,204);
  assert.deepEqual(ingress(session),{mode:"sandbox",origin,peer:address});
  assert.equal(ingress(new Request("https://alternate.invalid/api/notes",{headers:session.headers})),null);
  for (const bad of [{ origin: "https://other.invalid" }, {cookie:""}, {host:"localhost"}, { "x-forwarded-host": "other.invalid" },
    { "x-forwarded-proto": "http" }]) assert.equal((await POST(req({forwarded,...bad}, "POST"))).status, 404);
  for (const bad of [
    { "x-forwarded-for": "203.0.113.10" },
    { "x-real-ip": "198.51.100.8" },
    ...["", "bad", "fe80::1%zone", "192.0.2.10, 192.0.2.10", "192.0.2.10:443"].map(s =>
      ({ "x-forwarded-for": s, "x-vercel-forwarded-for": s })),
  ]) {
    assert.equal(HEAD(req({forwarded,...bad})).status, 403);
    assert.equal((await POST(req({forwarded,...bad}, "POST"))).status, 403);
  }
  for (const key of ["x-vercel-forwarded-for", "x-forwarded-for", "origin"]) {
    const r = req({forwarded}, "POST");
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
    NOTES_QA_BRANCH: qa.branch, NOTES_QA_BRANCH_NAME: qa.name, NOTES_QA_PROJECT: qa.project,
    NOTES_NEON_READ_KEY: "mock", NOTES_BACKUP_DATABASE_URL: url.href };
  t.after(() => { process.env = original; });
  const branch = { id: qa.branch, name: qa.name, project_id: qa.project, default: false,
    protected: false, parent_id: qa.parent, init_source: "schema-only",
    expires_at: new Date(Date.now() + 3600000).toISOString() };
  const ep = { id: endpoint.split(".")[0], project_id: qa.project, host: endpoint, branch_id: qa.branch };
  let change = {}, endpointChange = {};
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (path: string, options: RequestInit) => {
    assert.equal(options.redirect, "error");
    assert.ok(!options.method || options.method === "GET");
    paths.push(path);
    return Response.json(path.includes("/branches/") ? { branch: { ...branch, ...change } } :
      { endpoint: { ...ep, ...endpointChange } });
  });
  const verified = await verifiedBackupOptions();
  assert.equal(verified.username, "sticky_notes_backup");
  assert.equal(verified.host, endpoint);
  assert.equal(verified.ssl.rejectUnauthorized, true);
  const base = "https://console.neon.tech/api/v2/projects/" + qa.project;
  assert.deepEqual(paths, [base + "/branches/" + qa.branch, base + "/endpoints/" + ep.id]);
  for (change of [{ default: true }, { protected: true }, { primary: true }, { name: "main" },
    { name: "preview/test" }, { project_id: "other" }, { id: qa.parent }, { id: "br-other" },
    { default: undefined }, { protected: undefined }, { parent_id: "br-other" },
    { init_source: "parent-data" }, { init_source: undefined }, { expires_at: "expired" },
    { expires_at: "2000-01-01T00:00:00Z" }, { expires_at: undefined }]) {
    await assert.rejects(verifiedBackupOptions(), /verified disposable/);
  }
  change = {};
  for (endpointChange of [{ branch_id: qa.parent }, { branch_id: "br-other" }, { project_id: "other" },
    { id: "ep-other" }, { host: "ep-other.ap-southeast-1.aws.neon.tech" }]) {
    await assert.rejects(verifiedBackupOptions(), /does not belong/);
  }
  await assert.rejects(operatorTransaction("backup", true, async () => assert.fail()), /does not belong/);
  const configured = process.env;
  paths.length = 0;
  for (const invalid of [{ NODE_TLS_REJECT_UNAUTHORIZED: "0" }, { NOTES_QA_BRANCH: qa.parent }, { NOTES_QA_BRANCH_NAME: "main" },
    { NOTES_QA_PROJECT: "other" }, { NOTES_QA_ENDPOINT: "ep-other.ap-southeast-1.aws.neon.tech" },
    { NOTES_BACKUP_DATABASE_URL: url.href + "?sslmode=verify-full&channel_binding=require" },
    { NOTES_BACKUP_DATABASE_URL: "malformed" + url.password }]) {
    process.env = { ...configured, ...invalid };
    await assert.rejects(verifiedBackupOptions(), (e: Error) => !e.message.includes(url.password));
  }
  assert.equal(paths.length, 0);
});
