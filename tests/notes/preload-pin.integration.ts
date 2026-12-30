import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

test("only the exact production preload passes, including after cache warmup", async t => {
  // Simulate module startup in this isolated test process. No real loader or DB.
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const path = "/opt/fixture/test.so";
  const env = process.env = {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_NOTES_ENABLED: "1", STUDIO_NOTES_DIAGNOSTICS: "1", STUDIO_EXPIRY_ENABLED: "0", LD_PRELOAD: path,
    STUDIO_NOTES_PASSWORD: crypto.randomBytes(24).toString("hex"),
    STUDIO_NOTES_SENDER_SECRET: crypto.randomBytes(32).toString("hex"),
  } as NodeJS.ProcessEnv;
  const { target, unsafeTransport, studioHost, endpointId, studioBranch } = await import("../../lib/sticky-notes/config");
  const { GET, HEAD, POST } = await import("../../app/api/notes/route");
  Object.assign(env, { STUDIO_NOTES_DIRECT_HOST: studioHost, STUDIO_NOTES_ENDPOINT: endpointId,
    STUDIO_NOTES_BRANCH: studioBranch });
  const file = { uid: 0, mode: 0o100755, size: 64, dev: 1, ino: 7, ctimeMs: 10, mtimeMs: 10, isFile: () => true };
  const parent = { uid: 0, mode: 0o40755, isDirectory: () => true };
  t.mock.method(fs, "lstatSync", (name: string) => name === path ? { ...file } : parent);
  const real = t.mock.method(fs.realpathSync, "native", (): string => path);
  const open = t.mock.method(fs, "openSync", () => 42);
  t.mock.method(fs, "closeSync", () => {});
  t.mock.method(fs, "fstatSync", () => ({ ...file }));
  t.mock.method(fs, "readSync", (_fd: number, bytes: Buffer) => {
    bytes.set([0x7f, 69, 76, 70, 2, 1]);
    bytes.set([3, 0, 62, 0], 16);
    return bytes.length;
  });
  const blocked = () => {
    assert.equal(unsafeTransport(process.env), true);
    assert.equal(target(), null);
  };
  blocked(); // real digest of fixture path cannot match
  assert.equal(open.mock.callCount(), 0);
  let exact = false;
  t.mock.method(crypto, "createHash", (algorithm: string) => ({
    update: (input: string | Buffer) => ({ digest: () => {
      assert.equal(algorithm, "sha256");
      if (input === path) return "43899605683a78d834a168d999b050973e248c805e94b8c39fc2bbe8de1eee00";
      assert.ok(Buffer.isBuffer(input));
      return exact ? "0a8bd2b3ccfd68bed4b6820e3b4c822c3b05452fc74ca7def99f3c6fc51c3e09" : "0".repeat(64);
    } }),
  }));
  blocked(); // wrong file digest
  assert.equal(open.mock.callCount(), 2);
  exact = true;
  assert.equal(target()?.kind, "production");
  assert.equal(unsafeTransport(env), false);
  assert.equal(open.mock.callCount(), 3);
  assert.equal(unsafeTransport({ ...env }), true);
  assert.equal(target({ ...env }), null);
  for (const key of ["VERCEL", "VERCEL_ENV", "VERCEL_TARGET_ENV", "VERCEL_GIT_COMMIT_REF",
    "VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_REPO_SLUG", "NODE_ENV", "STUDIO_NOTES_ENABLED",
    "LD_PRELOAD_ALT", "PGHOST", "SSL_CERT_FILE", "OPENSSL_CONF", "NODE_TLS_REJECT_UNAUTHORIZED"]) {
    const prior = env[key];
    env[key] = "0";
    blocked();
    if (prior === undefined) delete env[key]; else env[key] = prior;
  }
  for (const value of [undefined, "", path + ":" + path, path + " " + path, "/tmp/other.so"]) {
    env.LD_PRELOAD = value;
    blocked();
  }
  env.LD_PRELOAD = path;
  parent.mode |= 2; blocked(); parent.mode &= ~2;
  parent.uid = 1; blocked(); parent.uid = 0;
  file.uid = 1; blocked(); file.uid = 0;
  file.mode = 0o100555; blocked(); file.mode = 0o100755;
  real.mock.mockImplementationOnce(() => "/tmp/other.so");
  assert.equal(target(), null);
  const host = "www.farisazhar.com";
  const req = (method: string, query = "") => new Request("https://" + host + "/api/notes" + query, {
    method, headers: { host, "x-forwarded-host": host, "x-forwarded-proto": "https",
      "x-vercel-forwarded-for": "192.0.2.2", "x-forwarded-for": "192.0.2.2", "x-notes-session": "1" },
  });
  assert.equal(HEAD(req("HEAD")).status, 204);
  assert.equal((await GET(req("GET"))).status, 400);
  assert.equal((await GET(req("GET", "?layout=desktop&left=0&top=0&right=1440&bottom=900"))).status, 404);
  assert.equal((await POST(req("POST"))).status, 404);
  exact = false;
  file.ctimeMs++;
  blocked();
  file.ino++;
  blocked();
});
