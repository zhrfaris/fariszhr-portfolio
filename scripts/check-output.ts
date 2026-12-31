// Offline release guard against accidentally publishing private inputs.
import { readdir, readFile, stat } from "node:fs/promises";
import { join, basename } from "node:path";
import { parsePackage } from "../lib/cases/manifest";
import { configuredStorage, localStorage, sha256 } from "../lib/cases/storage";
import { checkPublicMedia } from "./public-media";
import { restrictedStudies, publicStudies } from "../content/portfolio";

async function* files(dir: string): AsyncGenerator<string> {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (item.isDirectory()) yield* files(path);
    else if (item.isFile()) yield path;
  }
}

async function main() {
  await checkPublicMedia();
  const privateHashes = new Set<string>();
  const samples = new Set<string>();
  for (const entry of restrictedStudies) {
    const store = process.env.CASE_STORAGE === "packaged" ? configuredStorage() : localStorage(process.env.CASE_STUDY_ROOT ?? "");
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
  // Each approved public introduction has exactly a banner, logo and first figure.
  // Pin bytes and path. Never exempt the remainder of a restricted package.
  const intros = new Map<string, string>([
    ["public/case-intro/mpmd/banner.webp", "6ea50fcb91c1dc84b0b66c440e8a5be743a1e54238ccdaa60000c865040df614"],
    ["public/case-intro/mpmd/gojek.svg", "1f39fe3ecd68e24078bb6a88f1fc7cc6e6373bdda4f1be57ba54f04981cbab66"],
    ["public/case-intro/mpmd/figure-01.webp", "68d8837bb9f5bf96447a1ff57d90f6550acb8301dc35455326cddbcd1d593a6a"],
    ["public/case-intro/saved-address/banner.png", "4925486a1e3645d7e698a89dc876e3704d641d76a0fba49309998a7fd43f384e"],
    ["public/case-intro/saved-address/gojek.svg", "1f39fe3ecd68e24078bb6a88f1fc7cc6e6373bdda4f1be57ba54f04981cbab66"],
    ["public/case-intro/saved-address/01.png", "ece535ddf20e6dd124d5cb0ac7e9fa04ab3429848ea6bff39483711ca518030d"],
  ]);
  for (const [file, digest] of intros) {
    if (sha256(await readFile(file)) !== digest) throw Error("Changed case introduction");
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
      if (/\.(?:env|zip|tar|tgz|map|bundle|ts|tsx|py|log|md)$|(?:^|\/)(?:review\.txt|\.env(?:\..*)?|study\.json)$/i.test(file))
        throw Error("Non-release file in output");
      const bytes = await readFile(file);
      if ((privateHashes.has(sha256(bytes)) && intros.get(file) !== sha256(bytes)) || basename(file) === "study.json" ||
        needles.some(s => bytes.includes(s))) {
        throw Error("Private package content detected");
      }
      inspected++;
    }
  }
  for (const entry of publicStudies) {
    const html = await readFile(join(".next/server/app", entry.directory + ".html"), "utf8");
    if (!html.includes('class="case-study') || !html.includes('/case-media/' + entry.directory + '/') ||
        html.includes('id="passcode"') || html.includes("/case-art/"))
      throw Error("Unexpected static article output");
    for (const [, file] of html.matchAll(/<script[^>]* src="\/_next\/(static\/[a-zA-Z0-9_.%/()[\]-]+\.js)"/g)) {
      const js = await readFile(join(".next", decodeURIComponent(file)), "utf8");
      if (js.includes("passcode-error")) throw Error("Password UI in public scripts");
    }
  }
  console.log("Checked", inspected, "files against", privateHashes.size,
    "non-shared private digests and", needles.length, "editorial samples");
}
main().catch(() => {
  console.error("Output check failed. Inspect local packages and build output privately.");
  process.exitCode = 1;
});
