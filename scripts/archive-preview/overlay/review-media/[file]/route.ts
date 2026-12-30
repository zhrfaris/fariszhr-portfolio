import "server-only";
import { readFile } from "node:fs/promises";
export const dynamic = "force-dynamic";

export async function GET(req: Request, {params}: {params:Promise<{file:string}>}) {
  const {file}=await params;
  const mark = /^(mobile-(ready|blank|sent)|seal-(kyoto|hakuba|tokyo)|paper|stock|sheet|contact|discard|letterhead|change|inline|box|blank|rest|press|sent|previous|close-light|close-dark|switch-light|switch-dark|kyoto|hakuba|tokyo|wordmark|download|send)\.png$/.test(file);
  const derivative = /^0(0[1-9]|1[0-8])-(240|360|480|768|1080|1200|1440|2160|3240)-[0-9a-f]{16}\.jpg$/.test(file);
  const font = file==="inter.woff2";
  if (process.env.ARCHIVE_PRIVATE_QA !== "loopback-only" || !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.get("host") || "") ||
      req.headers.get("sec-fetch-site")==="cross-site" || !(mark || font || derivative)) return new Response(null, {status:404});
  const path = derivative ? process.env.ARCHIVE_DERIVATIVES : process.env.ARCHIVE_ARTWORK;
  if (!path) return new Response(null, { status: 404 });
  const bytes = await readFile(path+"/"+file).catch(() => null);
  if (!bytes) return new Response(null,{status:404});
  return new Response(bytes as BodyInit, {headers:{
    "Content-Type": derivative ? "image/jpeg" : font ? "font/woff2" : "image/png",
    "Cache-Control": derivative ? "private, max-age=86400, immutable" : "private, max-age=900",
    "Cross-Origin-Resource-Policy":"same-origin",
    "X-Robots-Tag":"noindex, nofollow, noarchive",
  }});
}
