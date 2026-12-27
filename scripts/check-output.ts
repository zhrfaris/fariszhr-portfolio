// Offline release guard against accidentally publishing private inputs.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, basename } from "node:path";
import { parsePackage } from "../lib/cases/manifest";
import { localStorage, sha256 } from "../lib/cases/storage";
import { publishedStudies } from "../content/portfolio";

async function* files(dir: string): AsyncGenerator<string> {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* files(path);
    else if (item.isFile()) yield path;
  }
}

async function main() {
  const store = localStorage(process.env.CASE_STUDY_ROOT ?? "");
  const privateHashes = new Set<string>();
  const samples = new Set<string>();
  for (const entry of publishedStudies) {
    if (entry.access.kind !== "restricted") continue;
    const source = await store.manifest(entry);
    const data = parsePackage(source, entry);
    privateHashes.add(sha256(Buffer.from(source)));
    for (const hash of Object.values(data.files)) privateHashes.add(hash);
    samples.add(data.study.subtitle);
    for (const { blocks } of data.study.chapters) {
      for (const block of blocks) {
        if (block.kind === "closing") samples.add(block.support);
        if ("html" in block) {
          const longest = block.html.split(/<[^>]*>/).sort((a, b) => b.length - a.length)[0];
          if (longest.length > 50) samples.add(longest.slice(0, 50));
        }
      }
    }
  }
  // These public wordmarks and fonts predate the private packages.
  for (const file of ["geist.woff", "gojek-sticker.svg", "pinhome-sticker.svg"])
    privateHashes.delete(sha256(await readFile(join("public/studio-assets", file))));

  let inspected = 0;
  const needles = [...samples].filter(Boolean).map(s => Buffer.from(s));
  for (const dir of ["public", ".next/static", ".next/server/app"]) {
    await stat(dir);
    for await (const file of files(dir)) {
      if (dir === ".next/server/app" && !/\.(html|rsc|body)$/.test(file)) continue;
      const bytes = await readFile(file);
      if (privateHashes.has(sha256(bytes)) || basename(file) === "study.json" ||
        needles.some(s => bytes.includes(s))) {
        throw Error("Private package content detected");
      }
      inspected++;
    }
  }
  console.log("Checked", inspected, "files against", privateHashes.size,
    "non-shared private digests and", needles.length, "editorial samples");
}
main().catch(() => {
  console.error("Output check failed. Inspect local packages and build output privately.");
  process.exitCode = 1;
});
