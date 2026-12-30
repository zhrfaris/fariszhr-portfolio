// Assemble an untracked, private preview outside the repository.
// Run at the root of a checkout, after npm ci. Never copies assets or .env.
import { mkdir, cp, readFile, writeFile, realpath, symlink } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { execFileSync } from "node:child_process";

const target = process.argv[2];
if (!target) throw Error("Pass a new directory outside the repository");
const repo = await realpath(".");
const root = join(await realpath(dirname(resolve(target))), basename(resolve(target)));
if (!relative(repo, root).startsWith(".." + sep)) throw Error("Use an external directory");
await mkdir(root, { mode: 0o700 });
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
for (const name of files) {
  if (/(^|\/)\.env(?:\.|$)/.test(name)) continue;
  await cp(name, join(root, name));
}
const overlay = "scripts/archive-preview/overlay";
await cp(overlay + "/archive-preview", join(root, "app/(public)/archive-preview"), {recursive:true});
await cp(overlay + "/review-media", join(root, "app/review-media"), {recursive:true});
await symlink(join(repo, "node_modules"), join(root, "node_modules"), "dir");
const path = join(root, "middleware.ts");
const text = await readFile(path, "utf8");
const before = "const path = request.nextUrl.pathname;";
const after = "const response = NextResponse.next();";
if (!text.includes(before) || !text.includes(after)) throw Error("Review middleware integration");
await writeFile(path, 'import { hosted } from "./scripts/archive-preview/guard";\n' + text.replace(before, before + `
  const review = path.startsWith("/archive-preview") || path.startsWith("/review-media/");
  const host = request.headers.get("host") ?? "";
  const local = !process.env.VERCEL_ENV && process.env.ARCHIVE_PRIVATE_QA === "loopback-only" &&
    /^(127[.]0[.]0[.]1|localhost)(:[0-9]+)?$/.test(host);
  if (review && !local) {
    if (!hosted() || "https://" + host !== process.env.ARCHIVE_PREVIEW_ORIGIN) {
      return new NextResponse(null, {status:404});
    }
    const supplied = request.headers.get("authorization");
    if (!supplied) {
      return new NextResponse(null,{status:401,headers:{
        "WWW-Authenticate":'Basic realm="Archive review"', "Cache-Control":"private, no-store",
      }});
    }
    const expected = "Basic " + btoa("archive:" + process.env.ARCHIVE_REVIEW_PASSWORD);
    let mismatch = supplied.length ^ expected.length;
    for (let i = 0; i < expected.length; i++) {
      mismatch |= expected.charCodeAt(i) ^ supplied.charCodeAt(i);
    }
    if (mismatch) {
      return new NextResponse(null,{status:404,headers:{"Cache-Control":"private, no-store"}});
    }
  }`).replace(after, after + `
  if (path.startsWith("/archive-preview")) {
    response.headers.set("Referrer-Policy","no-referrer");
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("X-Robots-Tag","noindex, nofollow, noarchive");
    response.headers.set("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
  }`));
