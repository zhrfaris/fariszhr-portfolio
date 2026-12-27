import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { publishedStudies, findStudy } from "../content/portfolio";
import { credentials, hashPassword, lifetime, signSession, validSession, verifyPassword } from "../lib/cases/password";
import { Attempts } from "../lib/cases/attempts";
import { parseRange } from "../lib/cases/range";
import { parsePackage, mediaType } from "../lib/cases/manifest";
import { r2Storage, sha256 } from "../lib/cases/storage";

test("salted passwords, case scope, tampering, expiry and rotation", async () => {
  const password = randomBytes(20).toString("hex");
  const key = randomBytes(48).toString("hex");
  const hash = await hashPassword(password);
  assert(await verifyPassword(password, hash));
  assert(!(await verifyPassword(password + "x", hash)));
  assert(!(await verifyPassword(password, "")));
  assert(!(await verifyPassword("x".repeat(257), hash)));
  const config = { hash, key };
  const clock = 1900000000;
  const session = signSession("one", config, clock);
  assert(validSession("one", session, config, clock + lifetime - 1));
  assert(!validSession("one", session, config, clock + lifetime));
  assert(!validSession("two", session, config, clock));
  assert(!validSession("one", session + "x", config, clock));
  assert(!validSession("one", session, { key, hash: hash + "x" }, clock));
  assert(!validSession("one", session, { key: key + "x", hash }, clock));
  assert(!credentials({ ...publishedStudies[0], access: { kind: "restricted", passwordEnv: "TEST_UNSET_CASE_HASH" } }));
});

test("attempt guard limits concurrency, per-client failures and case totals", () => {
  const guard = new Attempts();
  const a = guard.reserve("one", "a", 0)!;
  const b = guard.reserve("one", "b", 0)!;
  assert(!guard.reserve("one", "c", 0));
  a(true);
  b(true);
  for (let i = 0; i < 5; i++) guard.reserve("one", "a", 1)!(false);
  assert(!guard.reserve("one", "a", 2));
  guard.reserve("two", "a", 2)!(true);
  for (let i = 0; i < 25; i++) guard.reserve("one", String(i), 3)!(false);
  assert(!guard.reserve("one", "new", 4));
  guard.reserve("one", "a", 900004)!(true);
});

test("single video ranges, suffixes, clamping and rejection", () => {
  assert.deepEqual(parseRange("bytes=0-0", 10), { start: 0, end: 0 });
  assert.deepEqual(parseRange("bytes=2-", 10), { start: 2, end: 9 });
  assert.deepEqual(parseRange("bytes=-4", 10), { start: 6, end: 9 });
  assert.deepEqual(parseRange("bytes=0-400", 10), { start: 0, end: 9 });
  for (const bad of ["bytes=-", "bytes=1-0", "bytes=10-", "bytes=-0", "bytes=0-1,3-5", "other"])
    assert.equal(parseRange(bad, 10), null);
});

test("no unknown slugs, paths or unsupported copy reach the renderer", () => {
  assert.equal(findStudy("unknown-case"), undefined);
  for (const name of ["../asset.js", "x/y.svg", "study.json", "photo.png.js", "index.html"])
    assert(!mediaType(name));
  const entry = publishedStudies[0];
  const sample = {
    study: {
      slug: entry.slug, directory: entry.directory, category: "", title: ["Public"],
      logo: { file: "logo.svg", alt: "" },
      banner: { file: "logo.svg", alt: "", width: 1, height: 1 },
      subtitle: "", metadata: [],
      chapters: [{ id: "test", heading: "Test", label: "Test", variant: "",
        blocks: [{ kind: "story", slot: "test", html: "<p>Text</p>" }] }],
    },
    files: { "logo.svg": "0".repeat(64) },
  };
  assert(parsePackage(JSON.stringify(sample), entry));
  assert.throws(() => parsePackage(JSON.stringify(sample), { ...entry, slug: "different" }));
  assert.throws(() => parsePackage(JSON.stringify({ ...sample, files: {} }), entry));
  sample.study.chapters[0].blocks[0].html = "<script>unexpected</script>";
  assert.throws(() => parsePackage(JSON.stringify(sample), entry));
});

test("R2 adapter signs reads, verifies manifest and pins video range to object version", async (t) => {
  const data = new TextEncoder().encode("demo");
  const hash = sha256(data);
  const saved = process.env;
  process.env = {
    NODE_ENV: "test",
    R2_ACCOUNT_ID: "a".repeat(32), R2_BUCKET: "test", R2_RELEASE: "v1",
    R2_ACCESS_KEY_ID: randomBytes(8).toString("hex"),
    R2_SECRET_ACCESS_KEY: randomBytes(32).toString("hex"),
    MPMD_MANIFEST_SHA256: hash,
  };
  t.after(() => { process.env = saved; });
  const requests: Request[] = [];
  t.mock.method(globalThis, "fetch", async (request: Request) => {
    requests.push(request);
    assert(request.headers.has("authorization"));
    assert(!new URL(request.url).search);
    if (request.method === "HEAD") return new Response(null, { headers: {
      "content-length": "4", etag: '"v1"', "x-amz-meta-sha256": hash,
    } });
    if (request.headers.has("range")) {
      assert.equal(request.headers.get("if-match"), '"v1"');
      assert.equal(request.headers.get("range"), "bytes=1-2");
      return new Response("em", { status: 206, headers: { "content-range": "bytes 1-2/4" } });
    }
    return new Response(data);
  });
  const store = r2Storage();
  const entry = { ...publishedStudies[0], directory: "mpmd" };
  assert.equal(await store.manifest(entry), "demo");
  process.env.MPMD_MANIFEST_SHA256 = "0".repeat(64);
  await assert.rejects(store.manifest(entry));
  await assert.rejects(store.media("mpmd", "image.webp", "0".repeat(64)));
  await assert.rejects(store.media("mpmd", "../media.mp4", hash));
  const video = await store.media("mpmd", "video.mp4", hash);
  const bytes = await video.stream({ start: 1, end: 2 });
  assert.equal(await new Response(bytes).text(), "em");
  assert.equal(requests.length, 5);
});
