import { createHash } from "node:crypto";
import { photography } from "./photography";

type Asset = {
  publicId:string; version:number; name:string; format:"jpg"; width:number; height:number; bytes:number; sha256:string;
};
type Credentials = { cloud:string; secret:string };
type Reserve = (kib:number) => Promise<void>;
const hash = (data:Uint8Array) => createHash("sha256").update(data).digest("hex");
const invalid = () => new Error("Archive media unavailable");

// Only the opaque, same-origin path goes into the journal. Cloudinary long
// signatures cover the source including format, excluding the version segment.
export function authenticatedPhotos(data:Uint8Array, pin:string, credentials:Credentials,
  reserve:Reserve, request:typeof fetch = fetch) {
  const {cloud,secret} = credentials;
  if (!/^[\w-]{1,63}$/.test(cloud) || !secret || secret.length < 16 || hash(data) !== pin) throw invalid();
  const entries:Record<string,{variants:Asset[]}> = JSON.parse(Buffer.from(data).toString("utf8"));
  const catalogue = photography(entries, name => "/review-media/" + name);
  const allowed = new Map<string,Asset>();
  for (const {variants} of Object.values(entries)) {
    for (const v of variants) {
      if (v.publicId !== "archive/photographs/" + v.name.slice(0,-4) ||
          !Number.isSafeInteger(v.version) || v.version < 1 || v.bytes > 4_400_000) throw invalid();
      allowed.set(v.name,v);
    }
  }
  if (allowed.size !== 162) throw invalid();

  const pending = new Map<string,Promise<Uint8Array>>();
  async function retrieve(v:Asset) {
    await reserve(Math.ceil(v.bytes / 1024));
    const source = v.publicId + ".jpg";
    const signature = createHash("sha256").update(source + secret).digest("base64url").slice(0,32);
    const url = "https://res.cloudinary.com/" + cloud + "/image/authenticated/s--" +
      signature + "--/v" + v.version + "/" + source;
    const response = await request(url, { redirect:"error", cache:"no-store", credentials:"omit",
      signal:AbortSignal.timeout(10000), headers:{"Accept":"image/jpeg","Accept-Encoding":"identity"} });
    if (response.status !== 200 || response.headers.get("content-type") !== "image/jpeg" ||
        response.headers.get("content-length") !== String(v.bytes) || !response.body) {
      await response.body?.cancel();
      throw invalid();
    }
    const bytes = new Uint8Array(v.bytes);
    let offset = 0;
    const reader = response.body.getReader();
    while (true) {
      const {value:chunk,done} = await reader.read();
      if (done) break;
      if (offset + chunk.length > bytes.length) {
        await reader.cancel();
        throw invalid();
      }
      bytes.set(chunk,offset);
      offset += chunk.length;
    }
    if (offset !== v.bytes || bytes[0] !== 255 || bytes[1] !== 216 || hash(bytes) !== v.sha256) throw invalid();
    return bytes;
  }

  function read(name:string) {
    const v = allowed.get(name);
    if (!v) throw invalid();
    const active = pending.get(name);
    if (active) return active;
    const promise = retrieve(v).finally(() => pending.delete(name));
    pending.set(name,promise);
    return promise;
  }
  return { sources:catalogue.sources, has:(name:string) => allowed.has(name), read,
    download:(number:string) => catalogue.download(number,read) };
}
