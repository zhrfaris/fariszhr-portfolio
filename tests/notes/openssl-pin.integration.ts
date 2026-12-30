import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";

test("only paired production pins pass, rechecking config bytes on warm requests", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const so = "/opt/test.so", conf = "/opt/etc/test.cnf";
  const env = process.env = {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_COMMIT_REF: "main", VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_NOTES_ENABLED: "1", STUDIO_NOTES_DIAGNOSTICS: "1", STUDIO_EXPIRY_ENABLED: "0",
    STUDIO_NOTES_PASSWORD: crypto.randomBytes(24).toString("hex"),
    STUDIO_NOTES_SENDER_SECRET: crypto.randomBytes(32).toString("hex"),
    LD_PRELOAD: so, OPENSSL_CONF: conf,
  } as NodeJS.ProcessEnv;
  const { target, unsafeTransport, studioHost, studioBranch, endpointId } = await import("../../lib/sticky-notes/config");
  const { GET, HEAD, POST } = await import("../../app/api/notes/route");
  Object.assign(env, { STUDIO_NOTES_DIRECT_HOST: studioHost, STUDIO_NOTES_ENDPOINT: endpointId,
    STUDIO_NOTES_BRANCH: studioBranch });
  const file = { uid: 0, mode: 0o100755, dev: 1, ino: 2, size: 64, ctimeMs: 10, mtimeMs: 10,
    isFile: () => true, isSymbolicLink: () => false };
  const addon = { ...file, ino: 3 };
  const dir = { uid: 0, mode: 0o40755, isDirectory: () => true };
  let canonical = true, pathMatch = false, changed = false, byte = 1, reads = 0;
  t.mock.method(fs, "lstatSync", (name: string) => name === conf ? file : name === so ? addon : dir);
  t.mock.method(fs.realpathSync, "native", (name: string) => name === conf && !canonical ? so : name);
  t.mock.method(fs, "openSync", (name: string) => name === so ? 41 : 42);
  t.mock.method(fs, "closeSync", () => {});
  t.mock.method(fs, "fstatSync", (fd: number) => fd === 41 ? addon : changed ? { ...file, ino: 9 } : file);
  t.mock.method(fs, "readSync", (fd: number, data: Buffer) => {
    if (fd === 41) {
      data.set([0x7f, 69, 76, 70, 2, 1]);
      data.set([3, 0, 62, 0], 16);
    } else { reads++; data[0] = byte; }
    return data.length;
  });
  // Simulate the two observed digest pairs without loading a library or using external files.
  t.mock.method(crypto, "createHash", (algo: string) => ({
    update: (value: string | Buffer) => ({ digest: () => {
      assert.equal(algo, "sha256");
      if (value === so) return "43899605683a78d834a168d999b050973e248c805e94b8c39fc2bbe8de1eee00";
      if (value === conf && pathMatch) return "5fd27abf1e45242078cc9e9fd21d452f3992fc691f272d9c4e09afc9d5dfe13d";
      if (Buffer.isBuffer(value) && value[0] === 127) return "0a8bd2b3ccfd68bed4b6820e3b4c822c3b05452fc74ca7def99f3c6fc51c3e09";
      if (Buffer.isBuffer(value) && value[0] === 1) return "f638f9d5cfd18be31539af6fdd121cdd10be95e7543c7f5b36a47e2e0015457b";
      return "0".repeat(64);
    } }),
  }));
  function deny() {
    assert.equal(target(), null);
    assert.equal(unsafeTransport(env), true);
  }
  deny();
  assert.equal(reads, 0);
  pathMatch = true;
  assert.equal(target()?.kind, "production");
  assert.equal(unsafeTransport(env), false);
  assert.equal(reads, 2);
  byte = 2; deny(); byte = 1; // Same inode, mode, timestamps and size.
  changed = true; deny(); changed = false;
  canonical = false; deny(); canonical = true;
  file.uid = 1; deny(); file.uid = 0;
  file.mode = 0o100644; deny(); file.mode = 0o100755;
  dir.mode |= 2; deny(); dir.mode &= ~2;
  dir.uid = 1; deny(); dir.uid = 0;
  assert.equal(target({ ...env }), null);
  for (const key of ["OPENSSL_CONF", "LD_PRELOAD", "LD_PRELOAD_OTHER", "OPENSSL_CONF_INCLUDE",
    "OPENSSL_MODULES", "OPENSSL_ENGINES", "OPENSSL_UNKNOWN", "SSL_CERT_FILE", "PGHOST",
    "NODE_TLS_REJECT_UNAUTHORIZED", "VERCEL_ENV", "VERCEL_GIT_REPO_OWNER", "VERCEL_GIT_COMMIT_REF", "NODE_ENV"]) {
    const prior = env[key];
    env[key] = "0";
    deny();
    if (prior === undefined) delete env[key]; else env[key] = prior;
  }
  delete env.OPENSSL_CONF; deny(); env.OPENSSL_CONF = conf;
  delete env.LD_PRELOAD; deny(); env.LD_PRELOAD = so;
  const host = "www.farisazhar.com";
  const req = (method: string, query = "") => new Request("https://" + host + "/api/notes" + query, {
    method, headers: { host, "x-forwarded-host": host, "x-forwarded-proto": "https",
      "x-forwarded-for": "192.0.2.2", "x-vercel-forwarded-for": "192.0.2.2", "x-notes-session": "1" },
  });
  assert.equal(HEAD(req("HEAD")).status, 204);
  assert.equal((await GET(req("GET"))).status, 400);
  assert.equal((await GET(req("GET", "?layout=desktop&left=0&top=0&right=1440&bottom=900"))).status, 404);
  assert.equal((await POST(req("POST"))).status, 404);
});
