// Offline. Emit only allowlisted derivative properties to an external file.
import { readFile, writeFile, realpath } from "node:fs/promises";
import { basename, dirname, join, relative, sep } from "node:path";
import { createHash } from "node:crypto";

const [receipt, derivatives, destination] = process.argv.slice(2);
const parent = await realpath(dirname(destination));
if (!relative(await realpath("."), parent).startsWith(".." + sep)) throw Error("Use external output");
const records = (await readFile(receipt, "utf8")).trim().split("\n").map(s => JSON.parse(s));
if (records.length !== 162 || new Set(records.map(r => r.public_id)).size !== 162) throw Error("Unexpected inventory");
const catalogue = {};
for (let n = 1; n <= 18; n++) {
  const number = String(n).padStart(3, "0");
  const variants = [];
  for (const width of [240, 360, 480, 768, 1080, 1200, 1440, 2160, 3240]) {
    const prefix = "archive/photographs/" + number + "-" + width + "-";
    const r = records.find(item => item.public_id.startsWith(prefix));
    if (!r || r.type !== "authenticated" || r.format !== "jpg" || r.width !== width ||
        r.height !== width * 2 / 3 || !Number.isSafeInteger(r.version) || r.version < 1 ||
        !/^[a-f0-9]{64}$/.test(r.sha256) || r.public_id !== prefix + r.sha256.slice(0,16)) {
      throw Error("Unexpected derivative");
    }
    const name = basename(r.public_id) + ".jpg";
    const file = await readFile(join(derivatives, name));
    if (file.length !== r.bytes || createHash("sha256").update(file).digest("hex") !== r.sha256 ||
        createHash("md5").update(file).digest("hex") !== r.etag) throw Error("Checksum mismatch");
    variants.push({ name, publicId:r.public_id, version:r.version, width, height:r.height,
      format:"jpg", bytes:r.bytes, sha256:r.sha256 });
  }
  catalogue[number] = { variants };
}
const data = JSON.stringify(catalogue) + "\n";
await writeFile(join(parent, basename(destination)), data, {flag:"wx", mode:0o600});
console.log("162 verified derivatives", createHash("sha256").update(data).digest("hex"));
