// Node build step only. Never log a URL, manifest, provider response or error.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { photography } from "../../lib/archive/photography";
import { targetFailure } from "./target";

type Entry = { name: string; sha256: string; bytes: number; format: string; version: number };
type Photo = Entry & { publicId: string; width: number; height: number };
type Asset = Entry & { public_id: string; resource_type: "image" | "raw"; type: string };
export type ObjectSpec = Entry & { resource: "image" | "raw"; source: string };
// Never forward exception text, provider headers, paths, environment values or URLs.
const diagnostics = new WeakMap<Error,string>();
function failure(label:string) {
  const err = new Error("Archive staging denied");
  diagnostics.set(err,label);
  return err;
}
export function diagnostic(err:unknown) {
  return diagnostics.get(err as Error) ?? "internal";
}
function checkTarget(env:NodeJS.ProcessEnv) {
  const problem = targetFailure(env);
  if (problem) throw failure("target." + problem);
}
const hash = (b:Uint8Array|string) => createHash("sha256").update(b).digest("hex");
const budget = 116364590;
function decode(env:NodeJS.ProcessEnv,key:"ARCHIVE_PHOTOS_GZIP_B64"|"ARCHIVE_SUPPORT_GZIP_B64",size:number,pin:string) {
  const value=env[key];
  if (!value) throw failure(key+".missing");
  if (value.length>20000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw failure(key+".base64");
  let raw;
  try { raw=gunzipSync(Buffer.from(value,"base64"),{maxOutputLength:size}); }
  catch { throw failure(key+".gzip"); }
  if (raw.length!==size) throw failure(key+".size");
  if (hash(raw)!==pin) throw failure(key+".sha256");
  return raw;
}

export function inventory(env:NodeJS.ProcessEnv) {
  const photos=decode(env,"ARCHIVE_PHOTOS_GZIP_B64",41173,"32e1ab5ad6c87d60dfc01c86e3ef49f89d42656fdb4d421c0c707b3a1585fb39");
  const other=decode(env,"ARCHIVE_SUPPORT_GZIP_B64",8908,"0684b22b9374bb2675b2e20e2a6f69997a119c9b7440969c5dde65d94a832b59");
  try { return parseInventory(photos,other); }
  catch { throw failure("inventory.structure"); }
}

function parseInventory(photos:Buffer,other:Buffer) {
  const sets=JSON.parse(photos.toString("utf8"));
  photography(sets,name=>name);
  const variants=Object.values(sets as Record<string,{variants:Photo[]}>).flatMap(g=>g.variants);
  const info=JSON.parse(other.toString("utf8"));
  if (info.schema!==1 || variants.length!==162 || info.assets.length!==33) throw failure("inventory.structure");
  const files:ObjectSpec[]=variants.map(p=>{
    if (p.publicId+".jpg"!=="archive/photographs/"+p.name) throw failure("inventory.structure");
    return {...p,resource:"image",source:p.publicId+".jpg"};
  });
  const support=(info.assets as Asset[]).map(a=>{
    const {name,resource_type:resource,format,public_id:id,bytes,sha256}=a;
    if(a.type!=="authenticated" || !/^archive\/support\/[\w.-]+\/[\w.-]+$/.test(id) ||
       !/^(artwork\/[\w-]+\.(png|woff2)|editorial\/(journal|collection\.review)\.json)$/.test(name) ||
       !name.endsWith("."+format) || (format==="png" ? resource!=="image" || id.endsWith(".png")
         : resource!=="raw" || !id.endsWith("."+format))) throw failure("inventory.structure");
    const local=name.split("/")[1];
    files.push({...a,name:local,resource,source:resource==="raw"?id:id+".png"});
    return {name:local,bytes,sha256};
  }).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const index=JSON.stringify(support);
  if(hash(index)!=="fcc8f5f7897469231f2c70f67c4e9c4c6c15d2b6a46ecd5a011bcf61ba1877fa" ||
    files.length!==195 || new Set(files.map(a=>a.name)).size!==195 ||
    files.some(a=>!Number.isSafeInteger(a.version)||a.version<1||!Number.isSafeInteger(a.bytes)||
      a.bytes<1||a.bytes>4194304||!/^[a-f0-9]{64}$/.test(a.sha256)) ||
    files.reduce((n,a)=>n+a.bytes,0)!==budget)throw failure("inventory.structure");
  return {photos,index,files};
}

// Never copy provider text, credentials, asset identifiers or URLs into errors.
function providerStatus(response:Response) {
  const status=response.status;
  return Number.isInteger(status) && status>=100 && status<=599 ? String(status) : "invalid";
}

function denialHint(response:Response) {
  if(response.status!==401 && response.status!==403) return "";
  const hint=response.headers.get("x-cld-error")?.slice(0,256) ?? "";
  if(/invalid signature|signature (?:is )?(?:invalid|mismatch)|missing signature/i.test(hint)) return ".signature";
  if(/\bacl\b|access control|access denied|not allowed/i.test(hint)) return ".acl";
  if(/restricted|disabled|blocked/i.test(hint)) return ".restricted";
  if(/authentication|authorization|not authorized|invalid api key/i.test(hint)) return ".auth";
  return "";
}

// Diagnostic only after the pinned photo is rejected. One metadata GET, no
// enumeration, response parsing, redirects, retries or alternate credentials.
async function metadataStatus(photo:ObjectSpec,cloud:string,key:string|undefined,secret:string,request:typeof fetch) {
  if(!key || !/^[0-9]{1,32}$/.test(key)) return "key-unavailable";
  const id=encodeURIComponent(photo.source.slice(0,-4));
  const url="https://api.cloudinary.com/v1_1/"+cloud+"/resources/image/authenticated/"+id;
  const signal=AbortSignal.timeout(6000);
  try {
    const response=await request(url,{method:"GET",redirect:"error",cache:"no-store",credentials:"omit",signal,
      headers:{Authorization:"Basic "+Buffer.from(key+":"+secret).toString("base64")}});
    await response.body?.cancel().catch(()=>{});
    return providerStatus(response);
  } catch {
    return signal.aborted ? "timeout" : "request";
  }
}

export async function fetchObject(file:ObjectSpec,cloud:string,secret:string,request:typeof fetch) {
  // Standard authenticated delivery URL, matching Cloudinary SDK SHA-256 short mode.
  const signature=createHash("sha256").update(file.source+secret).digest("base64url").slice(0,8);
  const src="https://res.cloudinary.com/"+cloud+"/"+file.resource+"/authenticated/s--"+signature+
    "--/v"+file.version+"/"+file.source;
  const signal=AbortSignal.timeout(12000);
  let response:Response;
  try {
    response=await request(src,{redirect:"error",credentials:"omit",cache:"no-store",
      headers:{"Accept-Encoding":"identity"},signal});
  } catch {
    throw failure(signal.aborted ? "provider.timeout" : "provider.request");
  }
  const mime=response.headers.get("content-type")?.split(";")[0];
  const length=response.headers.get("content-length");
  // A streamed response may omit the header. The manifest still sets both
  // the hard allocation cap and the exact final length and SHA-256.
  const issue=response.status!==200 ? "provider.http."+providerStatus(response)+denialHint(response)
    : !response.body ? "provider.body"
    : length!==null && length!==String(file.bytes) ? "provider.content-length"
    : file.resource==="image" && mime!==(file.format==="png"?"image/png":"image/jpeg") ? "provider.mime"
    : null;
  if(issue || !response.body) {
    await response.body?.cancel().catch(()=>{});
    throw failure(issue ?? "provider.body");
  }
  const data=Buffer.alloc(file.bytes), reader=response.body.getReader();
  let offset=0;
  while(true) {
    const {done,value}=await reader.read().catch(()=>{
      throw failure(signal.aborted ? "provider.timeout" : "provider.stream");
    });
    if(done)break;
    if(offset+value.length>file.bytes){
      await reader.cancel().catch(()=>{});
      throw failure("provider.oversize");
    }
    data.set(value,offset);offset+=value.length;
  }
  if(offset!==file.bytes) throw failure("provider.truncated");
  if(hash(data)!==file.sha256) throw failure("provider.sha256");
  if(file.format==="json") {
    try { JSON.parse(data.toString("utf8")); } catch { throw failure("provider.json"); }
  }
  if(file.format==="woff2" && data.toString("ascii",0,4)!=="wOF2")throw failure("provider.woff2");
  return data;
}

export async function stage(env:NodeJS.ProcessEnv,request:typeof fetch) {
  checkTarget(env);
  const cloud=env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,secret=env.CLOUDINARY_API_SECRET;
  if(!cloud) throw failure("NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME");
  if(cloud!=="dvafoy3bz") throw failure("provider.cloud-mismatch");
  if(!secret || secret.length<16) throw failure("CLOUDINARY_API_SECRET");
  const {photos,index,files}=inventory(env);
  const license=await readFile("public/studio-assets/notes/Inter-LICENSE.txt")
    .catch(()=>{throw failure("license.read");});
  if(hash(license)!=="5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57")throw failure("license.sha256");
  // One fresh, non-public directory per build. No retries, reuse or cache reads.
  const root=join(process.cwd(),".archive-runtime");
  await mkdir(root,{mode:0o700}).catch(()=>{throw failure("storage.mkdir");});
  const save=(name:string,data:Uint8Array|string)=>writeFile(join(root,name),data,{flag:"wx",mode:0o600})
    .catch(()=>{throw failure("storage.write");});
  // Reuse the previously denied fourth manifest entry. Never download it twice.
  const probe=files[3];
  if(probe.resource!=="image" || probe.format!=="jpg" || !probe.source.endsWith(".jpg"))
    throw failure("probe.inventory");
  checkTarget(env);
  try {
    const bytes=await fetchObject(probe,cloud,secret,request);
    checkTarget(env);
    await save(probe.name,bytes);
  } catch (err) {
    const reason=diagnostic(err);
    if(/^provider[.]http[.](401|403)([.]|$)/.test(reason)) {
      checkTarget(env);
      const status=await metadataStatus(probe,cloud,env.CLOUDINARY_API_KEY,secret,request);
      throw failure("probe."+reason+".metadata."+status);
    }
    throw failure("probe."+reason);
  }
  let next=0, reserved=probe.bytes;
  let firstFailure:Error|undefined;
  async function worker(){
    while(!firstFailure && next<files.length){
      const item=files[next++];
      if(item===probe) continue;
      const ordinal=next;
      reserved+=item.bytes;
      try {
        checkTarget(env);
        if(reserved>budget)throw failure("inventory.budget");
        await save(item.name,await fetchObject(item,cloud!,secret!,request));
      } catch (err) {
        firstFailure ??= failure("item."+ordinal+"."+diagnostic(err));
      }
    }
  }
  await Promise.all(Array.from({length:6},worker));
  if(firstFailure) throw firstFailure;
  if(reserved!==budget) throw failure("inventory.budget");
  checkTarget(env);
  await save("photos.json",photos);
  await save("assets.json",index);
  checkTarget(env);
}
