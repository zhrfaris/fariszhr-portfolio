// Run inside a fresh, external release staging tree, before next build.
import { readFileSync, writeFileSync, existsSync, realpathSync } from "node:fs";
import { resolve, sep } from "node:path";
import { projectionBytes, releaseMedia } from "../../lib/archive/release/media";

const [, , source, pin] = process.argv;
const target = resolve("lib/archive/release/projection.json");
if (existsSync(".git") || !source || !pin || realpathSync(target) !== target ||
    realpathSync(source).startsWith(process.cwd()+sep) || readFileSync(target,"utf8").trim() !== "{}") {
  throw Error("Expected fresh staging tree, external public projection and reviewed pin");
}
const bytes = projectionBytes(JSON.parse(readFileSync(source,"utf8")));
releaseMedia(bytes, pin);
writeFileSync(target, bytes);
