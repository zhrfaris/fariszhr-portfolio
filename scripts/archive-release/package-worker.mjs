// Compile a standalone, credential-free Node Function from an explicit source list.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const out = resolve(process.argv[2] || ".");
if (out===process.cwd() || out.startsWith(process.cwd()+sep)) throw Error("Use a fresh external directory");
mkdirSync(out);
mkdirSync(out+"/api");
mkdirSync(out+"/public");
const write = (name,data) => writeFileSync(out+"/"+name,JSON.stringify(data,null,2)+"\n",{flag:"wx"});
const pkg = {name:"archive-wake",version:"1.0.0",private:true,engines:{node:"24.x"}};
write("package.json",pkg);
write("package-lock.json",{name:pkg.name,version:pkg.version,lockfileVersion:3,requires:true,packages:{"":pkg}});
// Copy only the pinned Studio build, its exact runtime files and license notices.
for (const line of readFileSync("scripts/archive-release/vendor.sha256","utf8").trim().split("\n")) {
  const [hash, file] = line.split(" ");
  if (!/^vendor\/studio-pq\/(?:lib\/|licenses\/)?[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(file))
    throw Error("Unexpected vendor path");
  const bytes=readFileSync(file);
  if (createHash("sha256").update(bytes).digest("hex")!==hash) throw Error("Unverified native file");
  mkdirSync(resolve(out,file,".."),{recursive:true});
  writeFileSync(resolve(out,file),bytes,{flag:"wx"});
}
write("vercel.json",{outputDirectory:"public",functions:{"api/wake.js":{maxDuration:30,includeFiles:"vendor/studio-pq/**"}}});
writeFileSync(out+"/public/404.html","Not found\n");
const sources=["lib/sticky-notes/link","lib/sticky-notes/native","scripts/archive-release/worker","scripts/archive-release/mail-photo","lib/archive/photography",
  ...["domain","privacy","service","store"].map(n=>"lib/archive/postcards/"+n),
  ...["credentials","database","policy","transport","wake"].map(n=>"lib/archive/release/"+n)];
const files=execFileSync(process.execPath,["node_modules/typescript/bin/tsc","--strict","--skipLibCheck","--resolveJsonModule",
  "--noEmitOnError","--target","es2022","--module","commonjs","--esModuleInterop","--listEmittedFiles",
  "--rootDir",".","--outDir",out+"/dist","scripts/archive-release/worker.ts"],{encoding:"utf8"});
const expected=sources.map(f=>"TSFILE: "+out+"/dist/"+f+".js").concat("TSFILE: "+out+"/dist/lib/archive/release/projection.json").sort();
if (files.trim().split(/\r?\n/).sort().join("\n")!==expected.join("\n")) throw Error("Review import graph");
writeFileSync(out+"/api/wake.js",'module.exports = require("../dist/scripts/archive-release/worker.js").default;\n');
