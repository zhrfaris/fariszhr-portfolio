// Build only. The authenticated object contains no paths or extraction instructions.
import { lstat, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { restrictedStudies } from "../content/portfolio";
import { parsePackage } from "../lib/cases/manifest";
import { packagedTarget } from "../lib/cases/packaged-target";
import { releaseIssues } from "../lib/cases/release";
import { manifestPin, sha256 } from "../lib/cases/storage";

const pin = "1abab74c78988d0e1ace21599ce9f45d16eabebebdb2ee9dc7539e8c68efa2e4";
const size = 29624691;
const magic = "ORIGIN-CASE-V1\n";
const reject = () => new Error("Invalid private release");

function verify(bytes: Buffer) {
  if (bytes.length !== size || sha256(bytes) !== pin || bytes.toString("ascii", 0, magic.length) !== magic)
    throw reject();
  let offset = magic.length;
  function next(hash?: string) {
    const length = bytes.readUInt32BE(offset);
    offset += 4;
    const data = bytes.subarray(offset, offset + length);
    if (!length || length !== data.length || sha256(data) !== hash) throw reject();
    offset += length;
    return data;
  }
  const result = new Map<string, Map<string, Buffer>>();
  for (const directory of ["mpmd", "saved-address"]) {
    const entry = restrictedStudies.find(e => e.directory === directory);
    if (!entry) throw reject();
    const manifest = next(manifestPin(directory));
    const { files } = parsePackage(manifest.toString("utf8"), entry);
    const paths = new Map([["study.json", manifest]]);
    for (const name of Object.keys(files).sort()) paths.set(name, next(files[name]));
    result.set(directory, paths);
  }
  if (offset !== size || result.size !== restrictedStudies.length) throw reject();
  return result;
}

export async function materialize(send = fetch, cwd = process.cwd()) {
  const env = process.env;
  if (packagedTarget() !== "production" || releaseIssues().length) throw reject();
  const store = env.BLOB_STORE_ID?.replace(/^store_/, "");
  const token = env.VERCEL_OIDC_TOKEN;
  if (!store || !/^[a-zA-Z0-9]{1,63}$/.test(store) || !token || /\s/.test(token)) throw reject();
  const destination = join(cwd, "private-runtime");
  const existing = await lstat(destination).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw reject();
  });
  if (existing) throw reject();

  const url = "https://" + store + ".private.blob.vercel-storage.com/cases/" + pin + ".bin";
  const response = await send(url, {
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(45000),
    headers: { Authorization: "Bearer " + token, "Accept-Encoding": "identity" },
  });
  const length = response.headers.get("content-length");
  if (response.status !== 200 || response.redirected || !response.body ||
      (length !== null && length !== String(size))) throw reject();
  const bytes = Buffer.alloc(size);
  let offset = 0;
  const reader = response.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.length > size - offset) throw reject();
      bytes.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset !== size) throw reject();
  const verified = verify(bytes);
  const temp = await mkdtemp(join(cwd, ".case-stage-"));
  try {
    for (const [directory, files] of verified) {
      await mkdir(join(temp, directory), { mode: 0o700 });
      for (const [name, data] of files)
        await writeFile(join(temp, directory, name), data, { flag: "wx", mode: 0o600 });
    }
    await rename(temp, destination);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
