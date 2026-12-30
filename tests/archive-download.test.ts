import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { photography, publishedPhotography } from "../lib/archive/photography";
import { collaboration } from "../lib/archive/contact";
import { download } from "../scripts/archive-preview/download";

const bytes = new Uint8Array([255, 216, 255, 217]);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const suffix = sha256.slice(0, 16);
const catalogue = Object.fromEntries(Array.from({ length: 18 }, (_, i) => {
  const id = String(i + 1).padStart(3, "0");
  return [id, { variants: [240, 360, 480, 768, 1080, 1200, 1440, 2160, 3240].map(width =>
    ({ name: [id, width, suffix].join("-") + ".jpg", width, height: width * 2 / 3, format: "jpg" as const, sha256, bytes: 4 })) }];
}));

test("only known IDs and the 2160 derivative can produce an attachment", async () => {
  const files = photography(catalogue, name => name);
  for (const id of Object.keys(catalogue)) {
    let read = "";
    const res = await files.download(id, async name => { read = name; return bytes; });
    assert.equal(read, id + "-2160-" + suffix + ".jpg");
    assert.equal(res.headers.get("content-disposition"), 'attachment; filename="The-Archive-' + id + '-2160.jpg"');
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.equal(res.status, 200);
  }
  for (const id of ["", "000", "019", "1", "001.jpg", "../001", "001\n", "001%2f", "__proto__"]) {
    assert.equal((await files.download(id, () => assert.fail())).status, 404);
  }
  assert.equal((await files.download("001", async () => bytes.slice(1))).status, 503);
  const corrupt = structuredClone(catalogue);
  corrupt["011"].variants[7].name = "../011.jpg";
  assert.throws(() => photography(corrupt, String));
  assert.equal((await download(new Request("https://example.invalid/archive-preview/download/001"), "001")).status, 404);
});

test("delivery adapters request exact JPEGs, without automatic transformations", async () => {
  for (const config of [{kind:"r2",domain:"media.example.invalid"}, {kind:"cloudinary",cloud:"demo"}] as const) {
    const base = config.kind === "r2" ? "https://media.example.invalid/" : "https://res.cloudinary.com/demo/image/upload/";
    const files = publishedPhotography(catalogue, config, async (url, options) => {
      assert.equal(url, base + "archive/photographs/016-2160-" + suffix + ".jpg");
      assert.equal(options?.redirect, "error");
      return new Response(bytes, { headers: { "content-type":"image/jpeg", "content-length":"4" } });
    });
    assert.equal((await files.download("016")).status, 200);
    assert.equal(files.sources("016").length, 9);
    assert.throws(() => files.sources("../016"));
  }
  assert.throws(() => publishedPhotography(catalogue, { kind: "r2", domain: "foo.example/path" }));
});

test("studio email draft only contains a single recipient, subject and body", () => {
  const url = new URL(collaboration("studio@example.invalid"));
  assert.equal(url.protocol, "mailto:");
  assert.deepEqual([...url.searchParams.keys()], ["subject","body"]);
  assert.throws(() => collaboration("studio@example.invalid?bcc=example@example.invalid"));
});
