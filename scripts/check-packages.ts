import { restrictedStudies, portfolio } from "../content/portfolio";
import { checkPublicMedia } from "./public-media";
import { parsePackage } from "../lib/cases/manifest";
import { configuredStorage } from "../lib/cases/storage";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

async function main() {
  for (const key of ["slug", "directory"] as const) {
    const values = portfolio.map((entry) => entry[key]);
    assert.equal(new Set(values).size, values.length, "Duplicate " + key);
    for (const value of values) assert.match(value, /^[a-z0-9-]+$/);
  }
  await checkPublicMedia();
  if (!restrictedStudies.length) return;
  const store = configuredStorage();
  for (const entry of restrictedStudies) {
    const data = parsePackage(await store.manifest(entry), entry);
    for (const [file, hash] of Object.entries(data.files)) {
      const media = await store.media(entry.directory, file, hash);
      const bytes = await new Response(await media.stream()).arrayBuffer();
      assert.equal(media.size, bytes.byteLength);
      assert.equal(createHash("sha256").update(new Uint8Array(bytes)).digest("hex"), hash);
    }
    console.log(entry.directory, data.study.chapters.length, "chapters,", Object.keys(data.files).length, "verified files");
  }
}
main().catch(() => {
  console.error("Package validation failed. Check the release, manifest, schema and media.");
  process.exitCode = 1;
});
