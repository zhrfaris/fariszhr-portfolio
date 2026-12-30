// Compile a standalone, credential-free Node Function from an explicit source list.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const out = resolve(process.argv[2] || ".");
if (out===process.cwd() || out.startsWith(process.cwd()+sep)) throw Error("Use a fresh external directory");
mkdirSync(out);
mkdirSync(out+"/api");
mkdirSync(out+"/public");
const write = (name,data) => writeFileSync(out+"/"+name,JSON.stringify(data,null,2)+"\n",{flag:"wx"});
const lock = JSON.parse(readFileSync("package-lock.json","utf8")).packages;
const dep = name => lock["node_modules/"+name];
const pkg = {name:"archive-wake",version:"1.0.0",private:true,engines:{node:"24.x"},
  dependencies:{postgres:dep("postgres").version}};
if (dep("postgres").dependencies) throw Error("Review worker dependencies");
write("package.json",pkg);
write("package-lock.json",{name:pkg.name,version:pkg.version,lockfileVersion:3,requires:true,
  packages:{"":pkg,"node_modules/postgres":dep("postgres")}});
write("vercel.json",{outputDirectory:"public",functions:{"api/wake.js":{maxDuration:30}}});
writeFileSync(out+"/public/404.html","Not found\n");
const sources=["scripts/archive-release/worker","lib/archive/photography",
  ...["domain","privacy","service","store"].map(n=>"lib/archive/postcards/"+n),
  ...["database","policy","transport","wake"].map(n=>"lib/archive/release/"+n)];
const files=execFileSync(process.execPath,["node_modules/typescript/bin/tsc","--strict","--skipLibCheck",
  "--noEmitOnError","--target","es2022","--module","commonjs","--esModuleInterop","--listEmittedFiles",
  "--rootDir",".","--outDir",out+"/dist","scripts/archive-release/worker.ts"],{encoding:"utf8"});
const expected=sources.map(f=>"TSFILE: "+out+"/dist/"+f+".js").sort();
if (files.trim().split(/\r?\n/).sort().join("\n")!==expected.join("\n")) throw Error("Review import graph");
writeFileSync(out+"/api/wake.js",'module.exports = require("../dist/scripts/archive-release/worker.js").default;\n');
