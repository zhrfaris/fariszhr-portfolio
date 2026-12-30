import "server-only";
import { createHash } from "node:crypto";
import { readFileSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { photography } from "../../lib/archive/photography";

const root = join(process.cwd(),".archive-runtime");
const photoPin = "32e1ab5ad6c87d60dfc01c86e3ef49f89d42656fdb4d421c0c707b3a1585fb39";
const invalid = () => new Error("Private review unavailable");
type Entry = {name:string; bytes:number; sha256:string};
function read(name:string, pin:string, max:number) {
  if (!/^[a-z0-9][a-z0-9.-]+$/.test(name) || name.includes("..") || !lstatSync(root).isDirectory())
    throw invalid();
  const path = join(root,name);
  const info = lstatSync(path);
  if (!info.isFile() || !info.size || info.size > max) throw invalid();
  const bytes = readFileSync(path);
  if (createHash("sha256").update(bytes).digest("hex") !== pin) throw invalid();
  return bytes;
}
function build() {
  const manifest:Record<string,{variants:Entry[]}> = JSON.parse(read("photos.json",photoPin,65536).toString("utf8"));
  const files = photography(manifest as Parameters<typeof photography>[0],name=>"/review-media/"+name);
  const other:Entry[] = JSON.parse(read("assets.json","fcc8f5f7897469231f2c70f67c4e9c4c6c15d2b6a46ecd5a011bcf61ba1877fa",32768).toString("utf8"));
  const assets = new Map(other.map(m=>[m.name,m]));
  const photos = new Map(Object.values(manifest).flatMap(g=>g.variants.map(m=>[m.name,m] as const)));
  if (other.length!==33 || assets.size!==33 || photos.size!==162 ||
      other.some(m=>!Number.isSafeInteger(m.bytes)||m.bytes<1||m.bytes>4194304) ||
      other.reduce((n,m)=>n+m.bytes,0)>16777216) throw invalid();
  function verified(map:Map<string,Entry>, name:string) {
    const file=map.get(name);
    if (!file || file.bytes>4194304) throw invalid();
    const bytes=read(name,file.sha256,file.bytes);
    if (bytes.length!==file.bytes) throw invalid();
    return bytes;
  }
  const photo = async (name:string) => verified(photos,name);
  return { sources:files.sources, has:(name:string)=>photos.has(name),read:photo,
    download:(id:string)=>files.download(id,photo), asset:(name:string)=>verified(assets,name) };
}
let cache:ReturnType<typeof build>|undefined;
export function reviewFiles(){return cache??=build();}
