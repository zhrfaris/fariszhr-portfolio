import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { test } from "node:test";
import { unsafeTransport } from "../../lib/sticky-notes/config";
import { preloadEvidence } from "../../lib/sticky-notes/preload-probe";

test("preload evidence never trusts names, follows links, loads code or grants access", t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const path = "/opt/runtime/private-canary.so";
  const probe = (value?: string) => {
    process.env = { NODE_ENV: "test", LD_PRELOAD: value };
    return preloadEvidence();
  };
  const file = { uid: 0, mode: 0o100755, size: 64, dev: 1, ino: 7, isFile: () => true };
  const parent = { uid: 0, mode: 0o40755, isDirectory: () => true };
  const stat = t.mock.method(fs, "lstatSync", (name: string) => name === path ? file : parent);
  const real = t.mock.method(fs.realpathSync, "native", (): string => path);
  const open = t.mock.method(fs, "openSync", () => 42);
  const close = t.mock.method(fs, "closeSync", () => {});
  const info = t.mock.method(fs, "fstatSync", () => file);
  const data = Buffer.alloc(64);
  t.mock.method(fs, "readSync", (_fd: number, buf: Buffer) => data.copy(buf));
  assert.equal(probe(), "prefix_only");
  assert.equal(unsafeTransport({ LD_PRELOAD_OTHER: "1" }), true);
  for (const bad of ["other", "/tmp/private.so", "/var/task/app.so", "/opt/../private.so",
    "/opt//private.so", "/opt/name.so\n", path + ":" + path, path + " " + path, "/opt/a.so?token"]) {
    assert.match(probe(bad), /^(outside_scope|invalid_or_list)$/);
  }
  assert.equal(stat.mock.callCount(), 0);
  parent.mode |= 2;
  assert.equal(probe(path), "unsafe_parent");
  parent.mode &= ~2;
  real.mock.mockImplementationOnce(() => "/tmp/other.so");
  assert.equal(probe(path), "noncanonical");
  file.uid = 1000;
  assert.equal(probe(path), "unsafe_file");
  file.uid = 0;
  file.mode |= 0o020;
  assert.equal(probe(path), "unsafe_file");
  file.mode &= ~0o020;
  file.size = 17 * 1024 * 1024;
  assert.equal(probe(path), "size_limit");
  file.size = 64;
  stat.mock.mockImplementationOnce(() => { throw Error(path); });
  assert.equal(probe(path), "unavailable");
  assert.equal(open.mock.callCount(), 0);
  info.mock.mockImplementationOnce(() => ({ ...file, ino: 8 }));
  assert.equal(probe(path), "changed");
  assert.equal(probe(path), "not_elf_x64_shared");
  data.set([0x7f, 69, 76, 70, 2, 1]);
  data.set([3, 0, 62, 0], 16);
  const digest = (input: Buffer | string) => createHash("sha256").update(input).digest("hex");
  assert.equal(probe(path), `canonical root=/opt uid=0 mode=755 path_sha256=${digest(path)} file_sha256=${digest(data)}`);
  assert.equal(unsafeTransport(process.env), true);
  assert.equal(open.mock.calls[0].arguments[1], fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  assert.equal(close.mock.callCount(), 3);
});
