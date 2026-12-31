import { packagedTarget } from "./packaged-target";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { AwsClient } from "aws4fetch";
import type { StudyEntry } from "@/content/portfolio";
import { digest, mediaType } from "./manifest";
import type { Span } from "./range";

export interface Media {
  size: number;
  stream(range?: Span): Promise<ReadableStream<Uint8Array>>;
}
export interface Storage {
  manifest(entry: StudyEntry): Promise<string>;
  media(directory: string, file: string, hash: string): Promise<Media>;
}

export const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const safeName = /^[a-z0-9-]+$/;
function key(dir: string, file: string) {
  if (!safeName.test(dir) || (file !== "study.json" && !mediaType(file)))
    throw Error("Invalid package path");
  return dir + "/" + file;
}

// Packages are read-only for the lifetime of the process. Verify video via a
// stream once per file revision, then serve byte ranges without buffering it.
export function localStorage(path: string): Storage {
  return filesystem(path, false);
}
const pins = new Map([
  ["mpmd", "772f3a2a453e29ab72ee073e5a550860dcd0509e71035a432054c9ee032066a8"],
  ["saved-address", "6977eb2db54391d0d99dbec6b45a0dad45607395a077413a7fdf9727492cb80e"],
]);
export const manifestPin = (directory: string) => pins.get(directory);
function filesystem(path: string, packaged: boolean): Storage {
  if (!isAbsolute(path)) throw Error("Expected an absolute private root");
  const verified = new Map<string, string>();
  async function locate(dir: string, file: string) {
    const root = await realpath(path);
    const cwd = resolve(process.cwd());
    const target = join(root, key(dir, file));
    const invalid = packaged
      ? root !== join(cwd, "private-runtime") || !pins.has(dir)
      : root === cwd || root.startsWith(cwd + sep);
    if (invalid || await realpath(target) !== target || !(await stat(target)).isFile())
      throw Error("Unsafe package location");
    return target;
  }
  return {
    async manifest(entry) {
      const bytes = await readFile(await locate(entry.directory, "study.json"));
      if (packaged && sha256(bytes) !== pins.get(entry.directory)) throw Error("Bad manifest");
      return bytes.toString("utf8");
    },
    async media(dir, file, hash) {
      const target = await locate(dir, file);
      const { size, ino, ctimeMs } = await stat(target);
      const version = [ino, size, ctimeMs, hash].join(":");
      if (verified.get(target) !== version) {
        const h = createHash("sha256");
        for await (const chunk of createReadStream(target)) h.update(chunk);
        if (h.digest("hex") !== hash) throw Error("Media integrity mismatch");
        verified.set(target, version);
      }
      return {
        size,
        async stream(range) {
          return Readable.toWeb(createReadStream(target, range)) as ReadableStream<Uint8Array>;
        },
      };
    },
  };
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw Error("Incomplete storage configuration");
  return value;
}

// Only signed server-to-origin reads. No user-supplied endpoints or URLs.
// Each release has an immutable prefix and separately pinned manifest digests.
export function r2Storage(): Storage {
  const account = required("R2_ACCOUNT_ID");
  const bucket = required("R2_BUCKET");
  const version = required("R2_RELEASE");
  if (!/^[a-f0-9]{32}$/.test(account) || !safeName.test(bucket) || !safeName.test(version))
    throw Error("Invalid R2 configuration");
  const origin = `https://${account}.r2.cloudflarestorage.com/${bucket}/${version}/`;
  const client = new AwsClient({
    accessKeyId: required("R2_ACCESS_KEY_ID"),
    secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    service: "s3", region: "auto", retries: 1,
  });
  async function get(path: string, method = "GET", headers: Record<string, string> = {}) {
    const request = await client.sign(origin + path, { method, headers });
    const res = await fetch(request, {
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(90_000),
    });
    if (!res.ok || (!headers.range && res.status !== 200))
      throw Error("Private object unavailable");
    return res;
  }
  return {
    async manifest(entry) {
      const name = entry.directory.toUpperCase().replaceAll("-", "_");
      const expected = digest.parse(required(name + "_MANIFEST_SHA256"));
      const response = await get(key(entry.directory, "study.json"));
      const data = new Uint8Array(await response.arrayBuffer());
      if (sha256(data) !== expected) throw Error("Manifest integrity mismatch");
      return new TextDecoder().decode(data);
    },
    async media(dir, file, hash) {
      const path = key(dir, file);
      if (file.endsWith(".mp4")) {
        const meta = (await get(path, "HEAD")).headers;
        const size = Number(meta.get("content-length"));
        const tag = meta.get("etag");
        if (!tag || !Number.isSafeInteger(size) || size <= 0 || meta.get("x-amz-meta-sha256") !== hash)
          throw Error("Invalid video metadata");
        return {
          size,
          async stream(range) {
            const headers: Record<string, string> = { "if-match": tag };
            if (range) headers.range = `bytes=${range.start}-${range.end}`;
            const res = await get(path, "GET", headers);
            const length = range ? range.end - range.start + 1 : size;
            if (!res.body || res.status !== (range ? 206 : 200) ||
              (res.headers.has("content-length") && Number(res.headers.get("content-length")) !== length) ||
              (res.headers.has("etag") && res.headers.get("etag") !== tag) ||
              (range && res.headers.get("content-range") !== `bytes ${range.start}-${range.end}/${size}`))
              throw Error("Unexpected origin range");
            return res.body;
          },
        };
      }
      const data = new Uint8Array(await (await get(path)).arrayBuffer());
      if (sha256(data) !== hash) throw Error("Media integrity mismatch");
      return { size: data.length, async stream() { return new Response(data).body!; } };
    },
  };
}

export function configuredStorage(): Storage {
  const hosted = !!process.env.VERCEL_ENV || process.env.VERCEL === "1";
  if (process.env.CASE_STORAGE === "packaged") {
    if (hosted && !packagedTarget())
      throw Error("Unapproved packaged source");
    return filesystem(join(process.cwd(), "private-runtime"), true);
  }
  if (hosted && process.env.CASE_STORAGE !== "r2")
    throw Error("Hosted releases require private R2 storage");
  switch (process.env.CASE_STORAGE ?? "local") {
    case "local": return localStorage(required("CASE_STUDY_ROOT"));
    case "r2": return r2Storage();
    default: throw Error("Unknown storage provider");
  }
}
