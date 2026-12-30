import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import { GET, HEAD, POST } from "../../app/api/notes/route";
import { endpointId, studioBranch, studioHost, unsafeTransport } from "../../lib/sticky-notes/config";
import { transportEvidence } from "../../lib/sticky-notes/transport-probe";

test("two bounded transport snapshots classify all families without arbitrary keys, values or credentials", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const logs: unknown[][] = [];
  t.mock.method(console, "warn", (...args: unknown[]) => logs.push(args));
  const path = "/opt/runtime/canary.cnf";
  const data = Buffer.from("private-canary");
  const entry = { uid: 0, mode: 0o100644, dev: 1, ino: 10, size: data.length,
    isFile: () => true, isSymbolicLink: () => false };
  const dir = { uid: 0, mode: 0o40755, isDirectory: () => true, isSymbolicLink: () => false };
  const stat = t.mock.method(fs, "lstatSync", (name: string) => name === path ? entry : dir);
  const real = t.mock.method(fs.realpathSync, "native", (name: string) => name);
  const open = t.mock.method(fs, "openSync", () => 42);
  const close = t.mock.method(fs, "closeSync", () => {});
  const info = t.mock.method(fs, "fstatSync", () => entry);
  t.mock.method(fs, "readSync", (_fd: number, buf: Buffer) => data.copy(buf));
  const env = {
    NODE_ENV: "test" as const, VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_NOTES_ENABLED: "1", STUDIO_NOTES_DIAGNOSTICS: "1", STUDIO_EXPIRY_ENABLED: "0",
    STUDIO_NOTES_SENDER_SECRET: randomBytes(32).toString("hex"), STUDIO_NOTES_PASSWORD: randomBytes(24).toString("hex"),
    STUDIO_NOTES_DIRECT_HOST: studioHost, STUDIO_NOTES_BRANCH: studioBranch, STUDIO_NOTES_ENDPOINT: endpointId,
    OPENSSL_CONF: path, OPENSSL_MODULES: "/opt/modules", OPENSSL_CANARY: "private-canary",
    SSL_CERT_FILE: "/tmp/canary.pem", SSL_CERT_CANARY: "private-canary", PGHOST: "private-canary",
    PGPASSWORD: "private-canary", LD_PRELOAD: "invalid",
  };
  const url = "https://www.farisazhar.com/api/notes";
  process.env = { ...env, STUDIO_NOTES_DIAGNOSTICS: "0" };
  assert.equal((await GET(new Request(url))).status, 404);
  assert.equal(stat.mock.callCount(), 0);
  assert.deepEqual(logs, []);
  process.env = env;
  assert.equal(unsafeTransport(env), true);
  assert.equal((await POST(new Request(url, { method: "POST" }))).status, 404);
  assert.deepEqual(logs, []);
  for (let n = 0; n < 4; n++) assert.equal(HEAD(new Request(url, { method: "HEAD" })).status, 404);
  const hash = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");
  const snapshot = ["[studio-transport]", JSON.stringify({
    OPENSSL_CONF: "file uid=0 mode=644 path_sha256=" + hash(path) + " file_sha256=" + hash(data),
    OPENSSL_MODULES: "directory uid=0 mode=755 path_sha256=" + hash(env.OPENSSL_MODULES),
    openssl_other: "present", SSL_CERT_FILE: "outside_scope", cert_other: "present",
    PGHOST: "present", pg_other: "present", preload: "rejected",
  })];
  assert.deepEqual(logs, [snapshot, ["[studio-ingress]", "openssl"], snapshot]);
  assert.equal(open.mock.callCount(), 2);
  assert.equal(close.mock.callCount(), 2);
  const check = (result: string) => assert.equal(JSON.parse(transportEvidence()).OPENSSL_CONF, result);
  dir.mode |= 2; check("unsafe_parent"); dir.mode &= ~2;
  entry.uid = 1000; check("owner"); entry.uid = 0;
  entry.mode |= 2; check("unsafe_mode"); entry.mode &= ~2;
  real.mock.mockImplementationOnce(() => "/tmp/canary");
  check("noncanonical");
  info.mock.mockImplementationOnce(() => ({ ...entry, ino: 2 }));
  check("changed");
  stat.mock.mockImplementationOnce(() => { throw Error(path); });
  check("unavailable");
  process.env = { ...env, OPENSSL_CONF: "/opt/../canary.cnf", VERCEL_GIT_REPO_OWNER: undefined };
  check("outside_scope");
  assert.equal(JSON.parse(transportEvidence()).VERCEL_GIT_REPO_OWNER, "missing");
});
