import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { publicStudies, restrictedStudies } from "../content/portfolio";
import { checkPublicMedia } from "./public-media";

// Intro-only release. No storage materialization or session verification.
async function main() {
  assert.deepEqual(publicStudies.map(s => s.directory), ["atlas"]);
  assert.deepEqual(restrictedStudies.map(s => s.directory).sort(), ["mpmd", "saved-address"]);
  await checkPublicMedia();
  await assert.rejects(lstat("private-runtime"), { code: "ENOENT" });
  const hash = createHash("sha256");
  async function files(root: string): Promise<string[]> {
    assert((await lstat(root)).isDirectory());
    const result: string[] = [];
    for (const name of await readdir(root)) {
      const path = root + "/" + name;
      const stat = await lstat(path);
      if (stat.isDirectory()) result.push(...await files(path));
      else {
        assert(stat.isFile());
        result.push(path);
      }
    }
    return result;
  }
  const paths = [...await files("content/intros"), ...await files("public/case-intro")].sort();
  for (const path of paths) {
    hash.update(path).update("\0").update(createHash("sha256").update(await readFile(path)).digest());
  }
  assert.equal(hash.digest("hex"), "61c88d7a2f1f1d398ce5cf2de2cdca05bc902e9e5aae725d8cf51dee1fe5fb12");
}

main().catch(() => {
  console.error("Intro-only release validation failed");
  process.exitCode = 1;
});
