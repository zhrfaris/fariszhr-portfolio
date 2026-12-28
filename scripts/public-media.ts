import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { publicStudies } from "../content/portfolio";
import { readArticle } from "../lib/cases/article";
import { mediaType, parsePackage } from "../lib/cases/manifest";

const sha = (value: Buffer | string) => createHash("sha256").update(value).digest("hex");

async function checkDirectory(root: string, expected: string[]) {
  const files = await readdir(root).catch((e) => {
    if (e.code === "ENOENT" && !expected.length) return [];
    throw e;
  });
  if (files.sort().join("\n") !== expected.sort().join("\n"))
    throw Error("Unexpected or missing publication files in " + root);
}

// Reject stale files when moving a study to restricted access. Pin the
// original media, including assets referenced only by the motion player.
export async function checkPublicMedia() {
  const root = "public/case-media";
  await checkDirectory(root, publicStudies.map((entry) => entry.directory));
  await checkDirectory("content/articles", publicStudies.map((entry) => entry.directory + ".json"));
  let total = 0;
  for (const entry of publicStudies) {
    if (entry.access.kind !== "public") throw Error("Restricted publication");
    const folder = join(root, entry.directory);
    if (!(await lstat(folder)).isDirectory() ||
        !(await lstat(join("content/articles", entry.directory + ".json"))).isFile())
      throw Error("Invalid publication path");
    const files: Record<string, string> = {};
    for (const name of (await readdir(folder)).sort()) {
      const file = join(folder, name);
      if (!mediaType(name) || !(await lstat(file)).isFile()) throw Error("Unexpected media");
      files[name] = sha(await readFile(file));
    }
    const digest = sha(JSON.stringify(Object.entries(files)));
    if (digest !== entry.access.mediaDigest) throw Error("Media mismatch for " + entry.directory);
    const study = await readArticle(entry);
    parsePackage(JSON.stringify({ study, files }), entry);
    total += Object.keys(files).length;
  }
  console.log("Verified public media", total);
}
