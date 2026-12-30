import "server-only";
import { operatorPreview } from "./target";
import { allowed } from "./control";
import { reviewFiles } from "./files";
import { privateHeaders, unavailable } from "./guard";
import { photoNumber } from "../../lib/archive/photography";
const mark = /^(mobile-(ready|blank|sent)|seal-(kyoto|hakuba|tokyo)|paper|stock|sheet|contact|discard|letterhead|change|inline|box|blank|rest|press|sent|previous|close-light|close-dark|switch-light|switch-dark|kyoto|hakuba|tokyo|wordmark|download|send)\.png$/;
export async function visualMedia(req:Request,file:string,download=false) {
  const url = new URL(req.url);
  if (operatorPreview() && (download || (file.endsWith(".jpg") && !file.startsWith("011-")))) return unavailable();
  if (url.search || url.pathname !== (download ? "/archive-preview/download/" : "/review-media/")+file ||
      !["GET","HEAD"].includes(req.method) || !allowed(req.headers)) return unavailable();
  try {
    if (download) {
      if (!photoNumber(file)) return unavailable();
      const result = await reviewFiles().download(file);
      if (result.status !== 200) return unavailable();
      return result;
    }
    const font = file === "inter.woff2";
    if (font || mark.test(file)) {
      const bytes = reviewFiles().asset(file);
      return new Response(bytes as BodyInit,{headers:{...privateHeaders,
        ...(font ? { Link:'</studio-assets/notes/Inter-LICENSE.txt>; rel="license"; type="text/plain"' } : {}),
        "Content-Type":font?"font/woff2":"image/png"}});
    }
    const files = reviewFiles();
    if (!files.has(file)) return unavailable();
    const bytes = await files.read(file);
    return new Response(bytes as BodyInit,{headers:{...privateHeaders,"Content-Type":"image/jpeg","Content-Length":String(bytes.length)}});
  } catch { return new Response(null,{status:503,headers:privateHeaders}); }
}
