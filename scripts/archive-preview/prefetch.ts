// Node build step only. Never log a URL, manifest, provider response or error.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { photography } from "../../lib/archive/photography";
import { approved } from "./target";

type Entry = { name: string; sha256: string; bytes: number; format: string; version: number };
type Photo = Entry & { publicId: string; width: number; height: number };
type Asset = Entry & { public_id: string; resource_type: "image" | "raw"; type: string };
export type ObjectSpec = Entry & { resource: "image" | "raw"; source: string };
const error = () => new Error("Archive staging denied");
const hash = (b:Uint8Array|string) => createHash("sha256").update(b).digest("hex");
const budget = 116364590;
function decode(value:string | undefined,size:number,pin:string) {
  if (!value || value.length>20000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw error();
  const raw=gunzipSync(Buffer.from(value,"base64"),{maxOutputLength:size});
  if (raw.length!==size || hash(raw)!==pin) throw error();
  return raw;
}

export function inventory(env:NodeJS.ProcessEnv) {
  const photos=decode(env.ARCHIVE_PHOTOS_GZIP_B64,41173,"32e1ab5ad6c87d60dfc01c86e3ef49f89d42656fdb4d421c0c707b3a1585fb39");
  const other=decode(env.ARCHIVE_SUPPORT_GZIP_B64,8908,"0684b22b9374bb2675b2e20e2a6f69997a119c9b7440969c5dde65d94a832b59");
  const sets=JSON.parse(photos.toString("utf8"));
  photography(sets,name=>name);
  const variants=Object.values(sets as Record<string,{variants:Photo[]}>).flatMap(g=>g.variants);
  const info=JSON.parse(other.toString("utf8"));
  if (info.schema!==1 || variants.length!==162 || info.assets.length!==33) throw error();
  const files:ObjectSpec[]=variants.map(p=>{
    if (p.publicId+".jpg"!=="archive/photographs/"+p.name) throw error();
    return {...p,resource:"image",source:p.publicId+".jpg"};
  });
  const support=(info.assets as Asset[]).map(a=>{
    const {name,resource_type:resource,format,public_id:id,bytes,sha256}=a;
    if(a.type!=="authenticated" || !/^archive\/support\/[\w.-]+\/[\w.-]+$/.test(id) ||
       !/^(artwork\/[\w-]+\.(png|woff2)|editorial\/(journal|collection\.review)\.json)$/.test(name) ||
       !name.endsWith("."+format) || (format==="png" ? resource!=="image" || id.endsWith(".png")
         : resource!=="raw" || !id.endsWith("."+format))) throw error();
    const local=name.split("/")[1];
    files.push({...a,name:local,resource,source:resource==="raw"?id:id+".png"});
    return {name:local,bytes,sha256};
  }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const index=JSON.stringify(support);
  if(hash(index)!=="fcc8f5f7897469231f2c70f67c4e9c4c6c15d2b6a46ecd5a011bcf61ba1877fa" ||
    files.length!==195 || new Set(files.map(a=>a.name)).size!==195 ||
    files.some(a=>!Number.isSafeInteger(a.version)||a.version<1||!Number.isSafeInteger(a.bytes)||
      a.bytes<1||a.bytes>4194304||!/^[a-f0-9]{64}$/.test(a.sha256)) ||
    files.reduce((n,a)=>n+a.bytes,0)!==budget)throw error();
  return {photos,index,files};
}

export async function fetchObject(file:ObjectSpec,cloud:string,secret:string,request:typeof fetch) {
  const signature=createHash("sha256").update(file.source+secret).digest("base64url").slice(0,32);
  const src="https://res.cloudinary.com/"+cloud+"/"+file.resource+"/authenticated/s--"+signature+
    "--/v"+file.version+"/"+file.source;
  const response=await request(src,{redirect:"error",credentials:"omit",cache:"no-store",
    headers:{"Accept-Encoding":"identity"},signal:AbortSignal.timeout(12000)});
  const mime=response.headers.get("content-type")?.split(";")[0];
  if(response.status!==200||!response.body||response.headers.get("content-length")!==String(file.bytes)||
    (file.resource==="image" && mime!==(file.format==="png"?"image/png":"image/jpeg"))) {
    await response.body?.cancel();
    throw error();
  }
  const data=Buffer.alloc(file.bytes), reader=response.body.getReader();
  let offset=0;
  while(true) {
    const {done,value}=await reader.read();
    if(done)break;
    if(offset+value.length>file.bytes){await reader.cancel();throw error();}
    data.set(value,offset);offset+=value.length;
  }
  if(offset!==file.bytes || hash(data)!==file.sha256) throw error();
  if(file.format==="json") JSON.parse(data.toString("utf8"));
  if(file.format==="woff2" && data.toString("ascii",0,4)!=="wOF2")throw error();
  return data;
}

export async function stage(env:NodeJS.ProcessEnv,request:typeof fetch) {
  if (!approved(env)) throw error();
  const cloud=env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,secret=env.CLOUDINARY_API_SECRET;
  if(!cloud||!/^[\w-]{1,63}$/.test(cloud)||!secret||secret.length<16)throw error();
  const {photos,index,files}=inventory(env);
  const license=await readFile("public/studio-assets/notes/Inter-LICENSE.txt");
  if(hash(license)!=="5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57")throw error();
  // One fresh, non-public directory per build. No retries, reuse or cache reads.
  const root=join(process.cwd(),".archive-runtime");
  await mkdir(root,{mode:0o700});
  const save=(name:string,data:Uint8Array|string)=>writeFile(join(root,name),data,{flag:"wx",mode:0o600});
  let next=0, reserved=0, failed=false;
  async function worker(){
    while(!failed && next<files.length){
      const item=files[next++];
      reserved+=item.bytes;
      try {
        if(!approved(env)||reserved>budget)throw error();
        await save(item.name,await fetchObject(item,cloud!,secret!,request));
      } catch { failed=true; }
    }
  }
  await Promise.all(Array.from({length:6},worker));
  if(failed||reserved!==budget||!approved(env))throw error();
  await save("photos.json",photos);
  await save("assets.json",index);
}
