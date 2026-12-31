import assert from "node:assert/strict";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";

const root = resolve("private-runtime");
const packages = ["mpmd", "saved-address"];
assert.equal(await realpath(root), root);
assert.deepEqual((await readdir(root)).sort(), packages);
const all = new Set();
for (const name of packages) {
  const folder = join(root, name);
  const { files } = JSON.parse(await readFile(join(folder, "study.json"), "utf8"));
  const expected = ["study.json", ...Object.keys(files)];
  assert.deepEqual((await readdir(folder)).sort(), expected.sort());
  for (const f of expected) {
    const path = join(folder, f);
    assert.equal(await realpath(path), path);
    all.add(path);
  }
}
const found = new Set();
for (const trace of await readdir(".next", { recursive: true })) {
  if (!trace.endsWith(".nft.json")) continue;
  const file = resolve(".next", trace);
  const { files } = JSON.parse(await readFile(file, "utf8"));
  const paths = [...new Set(files.map(f => resolve(dirname(file), f)))];
  const assets = new Set(paths.filter(p => p.startsWith(root + sep)));
  if (!assets.size) continue;
  const page = packages.find(name => trace === 'server/app/(case-studies)/' + name + '/page.js.nft.json');
  const media = trace === "server/app/case-art/[slug]/[...path]/route.js.nft.json";
  assert.ok(page || media, "Unexpected private dependency");
  assert.deepEqual(assets, media ? all : new Set([join(root, page, "study.json")]));
  let bytes = (await stat(file.replace(/\.nft\.json$/, ""))).size;
  for (const p of paths) if ((await stat(p)).isFile()) bytes += (await stat(p)).size;
  assert.ok(bytes < 250000000);
  console.log(relative(process.cwd(), file), assets.size, "private files", bytes, "trace bytes");
  found.add(page || "media");
}
assert.equal(found.size, 3);
